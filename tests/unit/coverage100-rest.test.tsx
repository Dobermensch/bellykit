import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeGif } from '../../src/lib/gif'
import { extractGifFrames } from '../../src/lib/gifFrames'
import { applyNamedEffect, readJpegExif, stripImageMetadata } from '../../src/lib/imageTools'
import { jsonToTypescript } from '../../src/lib/logic'
import { htmlToPdf } from '../../src/lib/pdf'
import { decryptPdf, encryptPdf } from '../../src/lib/pdfCrypt'
import { inspectPdf, redactPdf } from '../../src/lib/pdfTools'
import { stageFile } from '../../src/lib/storage'
import * as storage from '../../src/lib/storage'
import { prepareVideo, recordProcessedVideo } from '../../src/lib/videoTools'
import { Num } from '../../src/tools/kit'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

vi.mock('mammoth', () => ({
  default: {
    convertToHtml: async () => ({ value: '<h1>Title</h1><p>Hello &amp; more</p><p>A &lt; B &gt; C</p>' }),
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState({}, '', '/')
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

async function png(name = 'sample.png', type = 'image/png') {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(20, 16)
  canvas.getContext('2d').fillStyle = '#22aa66'
  canvas.getContext('2d').fillRect(0, 0, 20, 16)
  return new File([canvas.toBuffer('image/png')], name, { type })
}

async function pdfFile(name = 'doc.pdf', type = 'application/pdf') {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([220, 160])
  page.drawText('CONFIDENTIAL', { x: 16, y: 100, size: 14, font })
  return new File([await doc.save()], name, { type })
}

describe('last reachable coverage paths', () => {
  it('covers remaining library edge cases', async () => {
    const width = 220
    const height = 220
    const data = new Uint8ClampedArray(width * height * 4)
    for (let p = 0; p < width * height; p++) {
      data[p * 4] = (p * 17) % 256
      data[p * 4 + 1] = (p * 31) % 256
      data[p * 4 + 2] = (p * 47) % 256
      data[p * 4 + 3] = 255
    }
    expect(encodeGif([{ data, width, height } as ImageData]).size).toBeGreaterThan(100)

    class EmptyDecoder {
      tracks = { ready: Promise.resolve(), selectedTrack: null }
      async decode() {
        return { image: { displayWidth: 4, displayHeight: 4, close() {} } }
      }
    }
    vi.stubGlobal('ImageDecoder', EmptyDecoder)
    expect((await extractGifFrames(new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'image/gif' }))).length).toBe(1)

    expect(readJpegExif(Uint8Array.from([0xff, 0xd8, 0x00, 0x11, 0x22, 0x33, 0x44]))).toBe('No EXIF block found')
    const rawJpeg = await png('photo.jpg', '')
    expect((await stripImageMetadata(rawJpeg)).type).toBe('image/jpeg')
    expect((await stripImageMetadata(new Blob([await (await png()).arrayBuffer()], { type: 'image/png' }))).type).toBe('image/png')
    const img = await (await import('../../src/lib/image')).loadImage(await png())
    expect(applyNamedEffect(img, 'green', 1).width).toBe(20)

    expect(jsonToTypescript('{"s":[{"id":1}]}')).toContain('interface')
    expect((await htmlToPdf('<!-- hidden --><h2></h2><h1>Title</h1><custom-tag>Hi</custom-tag>')).size).toBeGreaterThan(80)

    const source = new Uint8Array(await (await pdfFile()).arrayBuffer())
    const encrypted = await encryptPdf(source, 'secret')
    const text = Array.from(encrypted, (b) => String.fromCharCode(b)).join('')
    const noLength = text.replace(/\/Length\s+\d+/g, '/Length')
    await decryptPdf(Uint8Array.from(noLength, (ch) => ch.charCodeAt(0)), 'secret').catch(() => undefined)
    const oddHex = text.replace(/\/ID\s*\[\s*<([0-9A-Fa-f]+)>/, '/ID [<ABC>]')
    await decryptPdf(Uint8Array.from(oddHex, (ch) => ch.charCodeAt(0)), 'secret').catch(() => undefined)
    const trailingOctal = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /R 3 /O (ab\\7) /U (u) >>\nendobj\ntrailer\n<< /Encrypt 1 0 R /ID [<AA>] >>\n')
    await expect(decryptPdf(trailingOctal, 'x')).rejects.toThrow()

    const catalog = '%PDF-1.4\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Length 28 >>\nstream\n2 0 << /Type /Catalog >>\nendstream\nendobj\ntrailer\n<< /Root 2 0 R >>\n%%EOF\n'
    const encryptedStm = await encryptPdf(Uint8Array.from(catalog, (ch) => ch.charCodeAt(0)), 'secret')
    const decryptedStm = Array.from(await decryptPdf(encryptedStm, 'secret'), (b) => String.fromCharCode(b)).join('')
    expect(decryptedStm).toContain('%PDF')

    const noProducer = await PDFDocument.create()
    noProducer.addPage([120, 80])
    const saved = await noProducer.save()
    expect(await inspectPdf(new Blob([saved], { type: 'application/pdf' }), 'structure')).toMatch(/Producer/)

    const emptyContents = await PDFDocument.create()
    emptyContents.addPage([100, 100])
    expect((await redactPdf(new Blob([await emptyContents.save()], { type: 'application/pdf' }), 'MISSING')).size).toBeGreaterThan(40)

    await stageFile({ name: 'a.txt', type: 'text/plain', size: 1, blob: new Blob(['a']), detected: 'text' })
    const upgraded = indexedDB.open('bellykit', 2)
    await new Promise<void>((resolve, reject) => {
      upgraded.onupgradeneeded = () => resolve()
      upgraded.onsuccess = () => resolve()
      upgraded.onerror = () => reject(upgraded.error)
    })
    upgraded.result.close()
    await new Promise<void>((resolve, reject) => {
      const del = indexedDB.deleteDatabase('bellykit')
      del.onsuccess = () => resolve()
      del.onerror = () => reject(del.error)
    })

    const ready = document.createElement('video')
    await prepareVideo(ready)
    const canvasStream = { getVideoTracks: () => [{ stop() {} }], getTracks: () => [{ stop() {} }] }
    HTMLCanvasElement.prototype.captureStream = () => canvasStream as unknown as MediaStream
    ready.captureStream = () => ({ getAudioTracks: () => [], getTracks: () => [] }) as unknown as MediaStream
    const originalStream = globalThis.MediaStream
    // @ts-expect-error cover missing MediaStream branch
    globalThis.MediaStream = undefined
    expect((await recordProcessedVideo(ready, 'compress')).blob.size).toBeGreaterThan(0)
    globalThis.MediaStream = originalStream
  }, 30_000)

  it('loads staged files through tool handoff accept checks', async () => {
    const image = await png()
    const pdf = await pdfFile('staged.pdf', '')
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>'], 'icon.svg', { type: '' })
    const dxf = new File(['0\nLINE\n'], 'plan.dxf', { type: 'application/dxf' })
    const video = new File(['vid'], 'clip.mp4', { type: 'video/mp4' })
    const cases: [string, File][] = [
      ['image-crop', image],
      ['photo-editor', image],
      ['image-watermark', image],
      ['image-dimensions', image],
      ['image-to-base64', image],
      ['color-extractor', image],
      ['favicon-generator', image],
      ['image-to-ascii', image],
      ['svg-to-png', svg],
      ['jpg-to-png', image],
      ['pdf-merge', pdf],
      ['pdf-extract', pdf],
      ['pdf-to-images', pdf],
      ['pdf-inspector', pdf],
      ['pdf-viewer', pdf],
      ['pdf-watermark', pdf],
      ['images-to-pdf', image],
      ['dxf-viewer', dxf],
      ['qr-scanner', image],
      ['video-frames', video],
      ['browser-mockup', image],
      ['video-compress', video],
      ['video-compress', image],
      ['pdf-compress', pdf],
    ]
    for (const [slug, file] of cases) {
      vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: file.name, type: file.type, size: file.size, blob: file, detected: 'file' })
      vi.spyOn(storage, 'clearStagedFile').mockResolvedValue()
      window.history.replaceState({}, '', `/tools/${slug}?handoff=1`)
      const view = renderTool(slug)
      await waitFor(() => expect(view.container.textContent).toMatch(new RegExp(`${file.name}|files selected`)))
      await new Promise((resolve) => setTimeout(resolve, 30))
      view.unmount()
    }

    vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: 'notes.txt', type: 'text/plain', size: 4, blob: new Blob(['note']), detected: 'text' })
    vi.spyOn(storage, 'clearStagedFile').mockResolvedValue()
    window.history.replaceState({}, '', '/tools/image-crop?handoff=1')
    const rejected = renderTool('image-crop')
    await waitFor(() => expect(rejected.container.textContent).not.toContain('notes.txt'))
    rejected.unmount()
  }, 60_000)

  it('exercises remaining tool handlers and error branches', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(
      <div className="modal-backdrop" />,
    )
    const { Layout } = await import('../../src/components/Layout')
    const { MemoryRouter } = await import('react-router-dom')
    const layout = render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    )
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const backdrop = await layout.findByPlaceholderText('Search Bellykit tools')
    fireEvent.click(backdrop.closest('.modal-backdrop')!)
    layout.unmount()

    const changed = vi.fn()
    const num = render(<Num label="Qty" value={2} onChange={changed} />)
    fireEvent.change(num.getByLabelText('Qty'), { target: { value: '5' } })
    expect(changed).toHaveBeenCalledWith(5)
    num.unmount()

    const zip = new JSZip()
    zip.file('folder/', '')
    zip.file('folder/readme.txt', 'hello')
    zip.file('/', 'root')
    const archive = new File([await zip.generateAsync({ type: 'uint8array' })], 'files.zip', { type: 'application/zip' })
    const extract = renderTool('zip-extract')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, archive)
    await waitFor(() => expect(extract.container.textContent).toMatch(/readme|folder/))
    await user.click(within(extract.container).getByRole('button', { name: 'Download files' }))
    extract.unmount()

    const decrypt = renderTool('decrypt-file')
    await user.upload(decrypt.container.querySelector('input[type=file]') as HTMLInputElement, new File(['cipher'], '.bkenc'))
    fireEvent.change(decrypt.container.querySelector('input[type=password]')!, { target: { value: 'nope' } })
    await user.click(within(decrypt.container).getByRole('button', { name: 'Decrypt' }))
    decrypt.unmount()

    const dxf = renderTool('dxf-viewer')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLWPOLYLINE\n10\n0\n20\n0\n10\n1\n20\n1\n'], 'line.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    dxf.unmount()

    const qr = renderTool('qr-scanner')
    await user.click(within(qr.container).getByRole('button', { name: 'Scan' }))
    await user.upload(qr.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await user.click(within(qr.container).getByRole('button', { name: 'Scan' }))
    qr.unmount()

    const metro = renderTool('metronome')
    await user.click(within(metro.container).getByRole('button', { name: 'Start' }))
    await new Promise((resolve) => setTimeout(resolve, 700))
    await user.click(within(metro.container).getByRole('button', { name: 'Stop' }))
    metro.unmount()

    const video = renderTool('video-inspector')
    await user.click(within(video.container).getByRole('button', { name: 'Inspect' }))
    video.unmount()

    const rem = renderTool('px-to-rem')
    fireEvent.change(rem.container.querySelectorAll('input')[1], { target: { value: '20' } })
    rem.unmount()

    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelectorAll('input')[1], { target: { value: 'i' } })
    regex.unmount()

    const csvStudio = renderTool('csv-studio')
    fireEvent.change(csvStudio.container.querySelector('textarea')!, { target: { value: 'a,b' } })
    csvStudio.unmount()

    const stats = renderTool('statistics-calculator')
    fireEvent.change(stats.container.querySelector('textarea')!, { target: { value: '' } })
    expect(stats.container.textContent).toContain('Need numbers')
    stats.unmount()

    const playground = renderTool('js-playground')
    fireEvent.change(playground.container.querySelector('textarea')!, { target: { value: 'console.error("x"); 3' } })
    await user.click(within(playground.container).getByRole('button', { name: 'Run' }))
    playground.unmount()

    const find = renderTool('find-replace')
    fireEvent.change(find.container.querySelectorAll('textarea')[0], { target: { value: 'aaa' } })
    fireEvent.change(find.container.querySelectorAll('textarea')[1], { target: { value: 'a =>' } })
    await user.click(within(find.container).getByRole('button', { name: 'Compare' }))
    find.unmount()

    const blank = renderTool('pdf-delete-blank')
    const dark = await PDFDocument.create()
    const page = dark.addPage([80, 80])
    page.drawRectangle({ x: 0, y: 0, width: 80, height: 80, color: undefined })
    await user.upload(blank.container.querySelector('input[type=file]') as HTMLInputElement, new File([await dark.save()], 'dark.pdf', { type: 'application/pdf' }))
    await user.click(within(blank.container).getByRole('button', { name: 'Run' }))
    blank.unmount()

    const docxZip = new JSZip()
    docxZip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    docxZip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    docxZip.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>')
    docxZip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello &amp; more</w:t></w:r></w:p><w:p><w:r><w:t>A &lt; B &gt; C</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Title</w:t></w:r></w:p></w:body></w:document>')
    const docx = renderTool('docx-to-pdf')
    const docxBytes = await docxZip.generateAsync({ type: 'uint8array' })
    fireEvent.change(docx.container.querySelector('input[type=file]')!, { target: { files: [new File([docxBytes], 'file.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })] } })
    await user.click(within(docx.container).getByRole('button', { name: 'Convert text to PDF' }))
    await new Promise((resolve) => setTimeout(resolve, 80))
    docx.unmount()

    const analyzer = renderTool('csv-analyzer')
    fireEvent.change(analyzer.container.querySelector('textarea')!, { target: { value: '' } })
    analyzer.unmount()

    const stamp = renderTool('unix-timestamp')
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: '   ' } })
    stamp.unmount()

    const effects = renderTool('image-effects')
    fireEvent.change(effects.container.querySelector('input[type=number]')!, { target: { value: '4' } })
    effects.unmount()

    const filters = renderTool('image-filters')
    await user.upload(filters.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    filters.unmount()

    const dxfPdf = renderTool('dxf-to-pdf')
    await user.upload(dxfPdf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLINE\n10\n0\n20\n0\n11\n2\n21\n2\n0\nLWPOLYLINE\n10\n0\n20\n1\n10\n2\n20\n3\n'], 'a.dxf'))
    await user.click(within(dxfPdf.container).getByRole('button', { name: 'Export PDF' }))
    dxfPdf.unmount()

    const frames = renderTool('gif-frames')
    const gif = encodeGif([{ data: new Uint8ClampedArray(8 * 8 * 4).fill(120), width: 8, height: 8 } as ImageData])
    await user.upload(frames.container.querySelector('input[type=file]') as HTMLInputElement, new File([await gif.arrayBuffer()], 'a.gif', { type: 'image/gif' }))
    await user.click(within(frames.container).getByRole('button', { name: 'Extract frames' }))
    frames.unmount()

    const folder = renderTool('folder-inspector')
    await user.upload(folder.container.querySelector('input[type=file]') as HTMLInputElement, new File(['abc'], 'plain.txt', { type: '' }))
    folder.unmount()

    const sci = renderTool('scientific-calculator')
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: 'sqrt(9)' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    sci.unmount()

    const gray = renderTool('grayscale')
    await user.upload(gray.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await waitFor(() => expect(gray.container.querySelector('img.preview')).toBeTruthy())
    const canvas = gray.container.querySelector('canvas')
    canvas?.remove()
    await user.click(within(gray.container).getByRole('button', { name: 'Download PNG' }))
    gray.unmount()
  }, 60_000)
})
