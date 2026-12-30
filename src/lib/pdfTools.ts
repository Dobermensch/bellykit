import JSZip from 'jszip'
import { PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts, rgb, degrees } from 'pdf-lib'
import { canvasToBlob } from './image'
import { loadPdf, renderPdfPages, savePdf } from './pdf'

async function pdfjsDoc(file: Blob, password?: string) {
  const pdfjs = await import('pdfjs-dist')
  const { resolvePdfWorker } = await import('./pdf')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = resolvePdfWorker(worker)
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password }).promise
}

export async function inspectPdf(file: Blob, mode: string, other?: Blob | null) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = new TextDecoder().decode(bytes.slice(0, 16))
  const version = header.match(/%PDF-(\d\.\d)/)?.[1] ?? 'unknown'
  const doc = await loadPdf(file)
  const sizes = doc.getPages().map((page) => page.getSize())
  if (mode === 'counter') return `Pages: ${doc.getPageCount()}`
  if (mode === 'dimensions') return sizes.map((size, i) => `Page ${i + 1}: ${size.width.toFixed(1)} × ${size.height.toFixed(1)} pt`).join('\n')
  if (mode === 'size') return `File bytes: ${file.size}\nPages: ${doc.getPageCount()}\nAverage bytes/page: ${Math.round(file.size / Math.max(1, doc.getPageCount()))}`
  if (mode === 'version') return `PDF version: ${version}\nHeader: ${header.trim()}`
  const raw = new TextDecoder('latin1').decode(bytes)
  if (mode === 'fonts') {
    const fonts = [...new Set([...raw.matchAll(/\/BaseFont\s*\/([A-Za-z0-9+\-_]+)/g)].map((m) => m[1]))]
    return fonts.length ? fonts.map((name) => `Font: ${name}`).join('\n') : 'No embedded font names found'
  }
  if (mode === 'color') {
    const spaces = [...new Set([...raw.matchAll(/\/(DeviceRGB|DeviceGray|DeviceCMYK|ICCBased|CalRGB|Indexed)/g)].map((m) => m[1]))]
    return spaces.length ? spaces.map((name) => `Color space: ${name}`).join('\n') : 'No color space names found'
  }
  if (mode === 'attachments') {
    try {
      const pdf = await pdfjsDoc(file)
      const attachments = await pdf.getAttachments()
      if (!attachments || attachments.size === 0) return 'No attachments'
      return [...attachments.entries()].map(([name, item]) => `${name} (${item.content?.length ?? 0} bytes)`).join('\n')
    } catch {
      return raw.includes('/EmbeddedFiles') ? 'Embedded files dictionary present' : 'No attachments'
    }
  }
  if (mode === 'compare') {
    if (!other) throw new Error('Choose a second PDF to compare')
    const right = await loadPdf(other)
    const leftPages = await renderPdfPages(file, 1)
    const rightPages = await renderPdfPages(other, 1)
    const lines = [
      `Left pages: ${doc.getPageCount()}`,
      `Right pages: ${right.getPageCount()}`,
      `Left bytes: ${file.size}`,
      `Right bytes: ${other.size}`,
    ]
    const count = Math.max(leftPages.length, rightPages.length)
    for (let i = 0; i < count; i++) {
      const a = leftPages[i]?.text ?? ''
      const b = rightPages[i]?.text ?? ''
      lines.push(a === b ? `Page ${i + 1}: same text` : `Page ${i + 1}: text differs`)
    }
    return lines.join('\n')
  }
  if (mode === 'structure' || mode === 'studio') {
    return [
      `PDF version: ${version}`,
      `Pages: ${doc.getPageCount()}`,
      `Title: ${doc.getTitle() || '(none)'}`,
      `Author: ${doc.getAuthor() || '(none)'}`,
      `Producer: ${doc.getProducer() || '(none)'}`,
      ...sizes.map((size, i) => `Page ${i + 1} media box: ${size.width.toFixed(1)} × ${size.height.toFixed(1)}`),
      mode === 'studio' ? 'Studio lists version, metadata, and page boxes without rewriting the file.' : '',
    ].filter(Boolean).join('\n')
  }
  return `Pages: ${doc.getPageCount()}`
}

export async function cropPdf(file: Blob, inset = 36) {
  const doc = await loadPdf(file)
  doc.getPages().forEach((page) => {
    const { width, height } = page.getSize()
    const crop = Math.min(inset, width / 4, height / 4)
    page.setCropBox(crop, crop, width - crop * 2, height - crop * 2)
  })
  return savePdf(doc)
}

export async function nUpPdf(file: Blob) {
  const src = await PDFDocument.load(await (await loadPdf(file)).save())
  const out = await PDFDocument.create()
  const embedded = await out.embedPages(src.getPages())
  for (let i = 0; i < embedded.length; i += 2) {
    const page = out.addPage([842, 595])
    const left = embedded[i]
    const scale = Math.min(400 / left.width, 560 / left.height)
    page.drawPage(left, { x: 16, y: 20, width: left.width * scale, height: left.height * scale })
    const right = embedded[i + 1]
    if (right) page.drawPage(right, { x: 426, y: 20, width: right.width * scale, height: right.height * scale })
  }
  return savePdf(out)
}

export async function bookletPdf(file: Blob) {
  const src = await PDFDocument.load(await (await loadPdf(file)).save())
  const count = src.getPageCount()
  const padded = count % 4 === 0 ? count : count + (4 - (count % 4))
  const order: number[] = []
  for (let i = 0; i < padded / 2; i++) {
    const left = padded - 1 - i
    const right = i
    order.push(left, right)
  }
  const out = await PDFDocument.create()
  const embedded = await out.embedPages(src.getPages())
  for (let i = 0; i < order.length; i += 2) {
    const page = out.addPage([842, 595])
    for (const [slot, index] of [order[i], order[i + 1]].entries()) {
      const srcPage = embedded[index]
      if (!srcPage) continue
      const scale = Math.min(400 / srcPage.width, 560 / srcPage.height)
      page.drawPage(srcPage, { x: 16 + slot * 410, y: 20, width: srcPage.width * scale, height: srcPage.height * scale })
    }
  }
  return savePdf(out)
}

export async function interleavePdfs(first: Blob, second: Blob) {
  const a = await loadPdf(first)
  const b = await loadPdf(second)
  const out = await PDFDocument.create()
  const left = await out.copyPages(a, a.getPageIndices())
  const right = await out.copyPages(b, b.getPageIndices())
  const count = Math.max(left.length, right.length)
  for (let i = 0; i < count; i++) {
    if (left[i]) out.addPage(left[i])
    if (right[i]) out.addPage(right[i])
  }
  return savePdf(out)
}

export async function stampPdfMode(file: Blob, mode: string, text: string) {
  const doc = await loadPdf(file)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  doc.getPages().forEach((page, i) => {
    const { width, height } = page.getSize()
    if (mode === 'sign') {
      page.drawLine({ start: { x: 48, y: 64 }, end: { x: 240, y: 64 }, thickness: 1, color: rgb(0.1, 0.1, 0.1) })
      page.drawText(text || 'Signed', { x: 52, y: 72, size: 16, font: bold, color: rgb(0.1, 0.2, 0.45) })
      page.drawText('Signature', { x: 52, y: 48, size: 9, font })
    } else if (mode === 'annotate') {
      page.drawRectangle({ x: 36, y: height - 72, width: 180, height: 36, color: rgb(1, 0.95, 0.6), opacity: 0.9 })
      page.drawText(`Note: ${text || 'Review'}`, { x: 44, y: height - 58, size: 11, font })
    } else if (mode === 'editor') {
      page.drawText(text || 'Edited', { x: 48, y: height / 2, size: 18, font: bold, color: rgb(0.75, 0.2, 0.15), rotate: degrees(0) })
    } else if (mode === 'header') {
      page.drawText(text, { x: 36, y: height - 28, size: 12, font })
    } else if (mode === 'date') {
      page.drawText(new Date().toISOString().slice(0, 10), { x: 36, y: 28, size: 12, font })
    } else if (mode === 'bates') {
      page.drawText(`${text}-${String(i + 1).padStart(4, '0')}`, { x: width - 120, y: 24, size: 10, font })
    }
  })
  return savePdf(doc)
}

export async function flattenPdf(file: Blob) {
  const doc = await loadPdf(file)
  try { doc.getForm().flatten() } catch { /* no form fields */ }
  return savePdf(doc)
}

async function rebuildPdf(file: Blob, password: string | undefined, redact?: string) {
  const pdf = await pdfjsDoc(file, password)
  const out = await PDFDocument.create()
  const font = await out.embedFont(StandardFonts.Helvetica)
  const needle = redact?.trim() ?? ''
  for (let i = 1; i <= pdf.numPages; i++) {
    const src = await pdf.getPage(i)
    const viewport = src.getViewport({ scale: 1.5 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    const ctx = canvas.getContext('2d')!
    await src.render({ canvasContext: ctx, viewport, canvas }).promise
    const content = await src.getTextContent()
    const kept: { str: string; x: number; y: number; size: number }[] = []
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const x = item.transform[4]
      const y = item.transform[5]
      const size = Math.max(8, item.height || 12)
      if (needle && item.str.includes(needle)) {
        ctx.fillStyle = '#000'
        ctx.fillRect(x * 1.5, viewport.height - (y + size) * 1.5, Math.max(12, item.width) * 1.5, size * 1.5 + 4)
        continue
      }
      kept.push({ str: item.str, x, y, size })
    }
    const png = await out.embedPng(await (await canvasToBlob(canvas)).arrayBuffer())
    const page = out.addPage([viewport.width / 1.5, viewport.height / 1.5])
    page.drawImage(png, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
    for (const item of kept) {
      page.drawText(item.str.slice(0, 120), { x: item.x, y: item.y, size: item.size, font, opacity: 0 })
    }
  }
  return savePdf(out)
}

async function decodeStream(stream: PDFRawStream) {
  const raw = stream.getContents()
  const filter = stream.dict.get(PDFName.of('Filter'))
  const name = filter ? filter.toString() : ''
  if (!name.includes('FlateDecode')) return raw
  const copy = new Uint8Array(raw.byteLength)
  copy.set(raw)
  const inflater = new DecompressionStream('deflate')
  const read = new Response(inflater.readable).arrayBuffer()
  const writer = inflater.writable.getWriter()
  await writer.write(copy)
  await writer.close()
  return new Uint8Array(await read)
}

function pageStreams(page: ReturnType<PDFDocument['getPage']>) {
  const contents = page.node.Contents()
  if (!contents) return []
  const items = contents instanceof PDFArray ? contents.asArray() : [contents]
  return items.map((item) => page.doc.context.lookup(item)).filter((item): item is PDFRawStream => item instanceof PDFRawStream)
}

function blankPhrase(content: string, phrase: string) {
  const hex = [...phrase].map((ch) => ch.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  const blankHex = '20'.repeat(phrase.length)
  return content.split(phrase).join(' '.repeat(phrase.length)).replace(new RegExp(hex, 'gi'), blankHex)
}

export async function redactPdf(file: Blob, phrase: string) {
  const needle = phrase.trim() || 'CONFIDENTIAL'
  const doc = await loadPdf(file)
  const pages = await pdfjsDoc(file)
  for (let i = 0; i < doc.getPageCount(); i++) {
    const page = doc.getPage(i)
    const src = await pages.getPage(i + 1)
    const content = await src.getTextContent()
    let matched = false
    for (const item of content.items) {
      if (!('str' in item) || !item.str.includes(needle)) continue
      matched = true
      page.drawRectangle({
        x: item.transform[4],
        y: item.transform[5] - 2,
        width: Math.max(12, item.width),
        height: Math.max(10, item.height || 12),
        color: rgb(0, 0, 0),
      })
    }
    if (!matched) continue
    for (const stream of pageStreams(page)) {
      const decoded = new TextDecoder('latin1').decode(await decodeStream(stream))
      const next = blankPhrase(decoded, needle)
      const replacement = doc.context.flateStream(Uint8Array.from(next, (ch) => ch.charCodeAt(0)))
      const ref = doc.context.register(replacement)
      page.node.set(PDFName.of('Contents'), ref)
    }
  }
  return savePdf(doc)
}

export async function unlockPdf(file: Blob, password: string) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encrypted = new TextDecoder('latin1').decode(bytes).includes('/Encrypt')
  if (!encrypted) {
    const doc = await PDFDocument.load(bytes)
    return { blob: await savePdf(doc), note: 'PDF was not encrypted. Pages and text were copied unchanged.' }
  }
  return {
    blob: await rebuildPdf(file, password),
    note: 'This PDF is encrypted. The PDF library cannot decrypt its content streams, so the unlocked file keeps a page image and places the extracted text back at the original positions.',
  }
}

export function pdfTextToCsv(pages: string[]) {
  const rows = [['page', 'text']]
  pages.forEach((text, i) => rows.push([String(i + 1), text.replace(/\s+/g, ' ').trim()]))
  return rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')
}

export async function pdfTextToXlsx(pages: string[]) {
  const zip = new JSZip()
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const rows = pages.map((text, i) => {
    const row = i + 2
    return `<row r="${row}"><c r="A${row}" t="inlineStr"><is><t>${i + 1}</t></is></c><c r="B${row}" t="inlineStr"><is><t>${escape(text.replace(/\s+/g, ' ').trim())}</t></is></c></row>`
  }).join('')
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="PDF" sheetId="1" r:id="rId1"/></sheets></workbook>')
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
  zip.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>page</t></is></c><c r="B1" t="inlineStr"><is><t>text</t></is></c></row>${rows}</sheetData></worksheet>`)
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
