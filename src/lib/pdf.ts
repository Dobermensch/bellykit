import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export function resolvePdfWorker(url: string) {
  if (/^(file|data):/.test(url)) return url
  const override = (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
  if (override) return override
  if (/^https?:/.test(url)) return url
  if (typeof location !== 'undefined' && location.protocol.startsWith('http') && !/jsdom/i.test(navigator.userAgent)) {
    return new URL(url, location.origin).href
  }
  if (typeof location !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) return new URL(url, location.origin).href
  return url
}

export async function loadPdf(file: Blob) {
  const bytes = await file.arrayBuffer()
  return PDFDocument.load(bytes, { ignoreEncryption: true })
}

export async function savePdf(doc: PDFDocument) {
  const bytes = await doc.save({ useObjectStreams: true })
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'application/pdf' })
}

export async function mergePdfs(files: Blob[]) {
  const out = await PDFDocument.create()
  for (const file of files) {
    const src = await loadPdf(file)
    const pages = await out.copyPages(src, src.getPageIndices())
    pages.forEach((p) => out.addPage(p))
  }
  return savePdf(out)
}

export async function extractPages(file: Blob, indices: number[]) {
  const src = await loadPdf(file)
  const out = await PDFDocument.create()
  const pages = await out.copyPages(src, indices)
  pages.forEach((p) => out.addPage(p))
  return savePdf(out)
}

export async function rotatePdf(file: Blob, angle: number) {
  const doc = await loadPdf(file)
  doc.getPages().forEach((page) => {
    const current = page.getRotation().angle
    page.setRotation(degrees((current + angle) % 360))
  })
  return savePdf(doc)
}

export async function stampPdf(
  file: Blob,
  text: string,
  opts: { size?: number; opacity?: number; rotate?: number; y?: number } = {},
) {
  const doc = await loadPdf(file)
  const font = await doc.embedFont(StandardFonts.HelveticaBold)
  const size = opts.size ?? 36
  doc.getPages().forEach((page) => {
    const { width, height } = page.getSize()
    page.drawText(text, {
      x: width / 2 - (text.length * size) / 4,
      y: opts.y ?? height / 2,
      size,
      font,
      color: rgb(0.75, 0.2, 0.15),
      opacity: opts.opacity ?? 0.25,
      rotate: degrees(opts.rotate ?? 30),
    })
  })
  return savePdf(doc)
}

export async function numberPdfPages(file: Blob) {
  const doc = await loadPdf(file)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = doc.getPages()
  pages.forEach((page, i) => {
    const { width } = page.getSize()
    const label = `${i + 1} / ${pages.length}`
    page.drawText(label, {
      x: width / 2 - 16,
      y: 18,
      size: 10,
      font,
      color: rgb(0.15, 0.2, 0.2),
    })
  })
  return savePdf(doc)
}

export async function stripPdfMetadata(file: Blob) {
  const doc = await loadPdf(file)
  doc.setTitle('')
  doc.setAuthor('')
  doc.setSubject('')
  doc.setKeywords([])
  doc.setProducer('')
  doc.setCreator('')
  return savePdf(doc)
}

export async function compressPdf(file: Blob) {
  return stripPdfMetadata(file)
}

export async function imagesToPdf(files: Blob[]) {
  const doc = await PDFDocument.create()
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50
    const image = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
    const page = doc.addPage([image.width, image.height])
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
  }
  return savePdf(doc)
}

export async function markdownToPdf(markdown: string) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const margin = 48
  const pageWidth = 595
  const pageHeight = 842
  let page = doc.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin
  for (const raw of markdown.replace(/\r/g, '').split('\n')) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw)
    const text = (heading ? heading[2] : raw).replace(/\*\*(.*?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')
    const size = heading ? 18 : 12
    const used = heading ? bold : font
    if (y < margin + size) {
      page = doc.addPage([pageWidth, pageHeight])
      y = pageHeight - margin
    }
    if (text) page.drawText(text, { x: margin, y, size, font: used, color: rgb(0.1, 0.12, 0.12) })
    y -= heading ? 26 : 16
  }
  return savePdf(doc)
}

export async function htmlToPdf(html: string) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const blocks: { text: string; size: number; heading: boolean }[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.replace(/\s+/g, ' ').trim()
      if (text) blocks.push({ text, size: 12, heading: false })
      return
    }
    if (!(node instanceof HTMLElement)) return
    const tag = node.tagName.toLowerCase()
    if (/^h[1-6]$/.test(tag)) {
      blocks.push({ text: node.textContent?.trim() || '', size: tag === 'h1' ? 22 : 16, heading: true })
      return
    }
    if (tag === 'p' || tag === 'li' || tag === 'div' || tag === 'section') {
      const text = node.textContent?.replace(/\s+/g, ' ').trim()
      if (text) blocks.push({ text, size: 12, heading: false })
      return
    }
    node.childNodes.forEach(walk)
  }
  parsed.body.childNodes.forEach(walk)
  let page = doc.addPage([595, 842])
  let y = 790
  for (const block of blocks) {
    if (y < 56) {
      page = doc.addPage([595, 842])
      y = 790
    }
    page.drawText(block.text.slice(0, 90), { x: 48, y, size: block.size, font: block.heading ? bold : font })
    y -= block.heading ? 28 : 18
  }
  return savePdf(doc)
}

export async function slidesToPdf(slides: string[]) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  slides.forEach((text, i) => {
    const page = doc.addPage([842, 595])
    page.drawText(`Slide ${i + 1}`, { x: 48, y: 540, size: 22, font: bold })
    const words = text.split(/\s+/).filter(Boolean)
    let line = ''
    let y = 500
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (next.length > 90) {
        page.drawText(line, { x: 48, y, size: 14, font })
        y -= 20
        line = word
      } else line = next
    }
    if (line) page.drawText(line, { x: 48, y, size: 14, font })
  })
  return savePdf(doc)
}

export async function textToPdf(text: string, title = 'Document') {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontSize = 12
  const margin = 48
  const lineHeight = 16
  const pageWidth = 595
  const pageHeight = 842
  const maxWidth = pageWidth - margin * 2
  const words = text.replace(/\r/g, '').split('\n')
  let page = doc.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin
  page.drawText(title, { x: margin, y, size: 16, font, color: rgb(0.08, 0.24, 0.24) })
  y -= 28
  const wrap = (line: string) => {
    const out: string[] = []
    let current = ''
    for (const word of line.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(next, fontSize) > maxWidth) {
        if (current) out.push(current)
        current = word
      } else current = next
    }
    if (current) out.push(current)
    return out.length ? out : ['']
  }
  for (const raw of words) {
    for (const line of wrap(raw)) {
      if (y < margin) {
        page = doc.addPage([pageWidth, pageHeight])
        y = pageHeight - margin
      }
      page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.12, 0.12) })
      y -= lineHeight
    }
  }
  return savePdf(doc)
}

export async function renderPdfPages(file: Blob, scale = 1.4) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = resolvePdfWorker(pdfWorker)
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data }).promise
  const pages: { canvas: HTMLCanvasElement; text: string }[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    const ctx = canvas.getContext('2d')!
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    const content = await page.getTextContent()
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
    pages.push({ canvas, text })
  }
  return pages
}
