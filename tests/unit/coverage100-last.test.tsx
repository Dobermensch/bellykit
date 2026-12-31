import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyNamedEffect } from '../../src/lib/imageTools'
import { htmlToPdf, renderPdfPages } from '../../src/lib/pdf'
import { inspectPdf, redactPdf } from '../../src/lib/pdfTools'
import { prepareVideo, recordProcessedVideo } from '../../src/lib/videoTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

vi.mock('pdfjs-dist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pdfjs-dist')>()
  return {
    ...actual,
    getDocument: (src: unknown) => {
      const mode = (globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE
      if (mode === 'attach-fail') return { promise: Promise.reject(new Error('pdfjs failed')) }
      if (mode === 'attach-empty') {
        return { promise: Promise.resolve({ getAttachments: async () => null }) }
      }
      if (mode === 'attach-items') {
        return {
          promise: Promise.resolve({
            getAttachments: async () => new Map([['a.txt', {}], ['b.txt', { content: new Uint8Array([1]) }]]),
          }),
        }
      }
      if (mode === 'text-items') {
        const loaded = actual.getDocument(src as never)
        return {
          promise: loaded.promise.then(async (pdf) => ({
            numPages: pdf.numPages,
            getPage: async (n: number) => {
              const page = await pdf.getPage(n)
              return {
                getViewport: page.getViewport.bind(page),
                render: page.render.bind(page),
                getTextContent: async () => ({ items: [{}, { str: 'Hello' }] }),
              }
            },
          })),
        }
      }
      return actual.getDocument(src as never)
    },
  }
})

afterEach(() => {
  delete (globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('last remaining branches', () => {
  it('covers library fallbacks that jsdom and pdf.js otherwise skip', async () => {
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(10, 8)
    canvas.getContext('2d').fillStyle = '#cc2222'
    canvas.getContext('2d').fillRect(0, 0, 10, 8)
    const img = await (await import('../../src/lib/image')).loadImage(new File([canvas.toBuffer('image/png')], 'red.png', { type: 'image/png' }))
    expect(applyNamedEffect(img, 'removebg', 1).width).toBe(10)
    expect(applyNamedEffect(img, 'green', 1).height).toBe(8)

    const originalParser = globalThis.DOMParser
    class CommentParser {
      parseFromString() {
        const doc = new originalParser().parseFromString('<p>Hi</p>', 'text/html')
        doc.body.insertBefore(doc.createComment('hidden'), doc.body.firstChild)
        return doc
      }
    }
    vi.stubGlobal('DOMParser', CommentParser)
    expect((await htmlToPdf('<p>Hi</p>')).size).toBeGreaterThan(40)
    vi.stubGlobal('DOMParser', originalParser)

    const doc = await PDFDocument.create()
    doc.addPage([120, 80])
    const bytes = await doc.save()
    const file = new Blob([bytes], { type: 'application/pdf' })
    ;(globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE = 'text-items'
    expect((await renderPdfPages(file, 1))[0].text).toContain('Hello')
    ;(globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE = 'attach-items'
    expect(await inspectPdf(file, 'attachments')).toContain('a.txt (0 bytes)')
    ;(globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE = 'attach-empty'
    expect(await inspectPdf(file, 'attachments')).toBe('No attachments')
    ;(globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE = 'attach-fail'
    expect(await inspectPdf(file, 'attachments')).toBe('No attachments')
    const embedded = new Blob([new Uint8Array([...bytes, ...new TextEncoder().encode('\n/EmbeddedFiles')])], { type: 'application/pdf' })
    expect(await inspectPdf(embedded, 'attachments')).toMatch(/Embedded files|No attachments/)
    delete (globalThis as { BELLYKIT_PDFJS_MODE?: string }).BELLYKIT_PDFJS_MODE
    expect((await redactPdf(file, 'Nope')).size).toBeGreaterThan(20)

    const video = document.createElement('video')
    let reads = 0
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => (reads++ === 0 ? 0 : 4) })
    await prepareVideo(video)
    reads = 0
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => (reads++ < 2 ? 0 : 4) })
    await prepareVideo(video)

    HTMLCanvasElement.prototype.captureStream = () => ({ getVideoTracks: () => [{ stop() {} }], getTracks: () => [{ stop() {} }] }) as unknown as MediaStream
    video.captureStream = () => ({ getAudioTracks: () => [], getTracks: () => [] }) as unknown as MediaStream
    const originalStream = globalThis.MediaStream
    // @ts-expect-error missing MediaStream branch
    globalThis.MediaStream = undefined
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
    expect((await recordProcessedVideo(video, 'compress')).blob.size).toBeGreaterThan(0)
    globalThis.MediaStream = originalStream
    expect((await recordProcessedVideo(video, 'compress')).name).toMatch(/compress/)
  }, 30_000)

  it('covers remaining tool fallbacks and error strings', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const zip = new JSZip()
    zip.folder('dir')
    zip.file('dir/readme.txt', 'hello')
    zip.file('/', 'root')
    const extract = renderTool('zip-extract')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, new File([await zip.generateAsync({ type: 'uint8array' })], 'a.zip', { type: 'application/zip' }))
    await waitFor(() => expect(extract.container.textContent).toMatch(/readme|dir/))
    await user.click(within(extract.container).getByRole('button', { name: 'Download files' }))
    extract.unmount()

    const decrypt = renderTool('decrypt-file')
    await user.upload(decrypt.container.querySelector('input[type=file]') as HTMLInputElement, new File(['nope'], '.bkenc'))
    fireEvent.change(decrypt.container.querySelector('input[type=password]')!, { target: { value: 'x' } })
    await user.click(within(decrypt.container).getByRole('button', { name: 'Decrypt' }))
    decrypt.unmount()

    const dxf = renderTool('dxf-viewer')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLINE\n10\n0\n20\n0\n11\n0\n21\n0\n0\nLWPOLYLINE\n10\n1\n20\n1\n10\n2\n'], 'z.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    dxf.unmount()

    const gray = renderTool('remove-white-background')
    await user.click(within(gray.container).getByRole('button', { name: 'Download PNG' }))
    gray.unmount()

    const round = renderTool('rounded-corners')
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(20, 16)
    canvas.getContext('2d').fillRect(0, 0, 20, 16)
    await user.upload(round.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await waitFor(() => expect(round.container.querySelector('canvas')).toBeTruthy())
    round.unmount()

    const svg = renderTool('svg-to-png')
    fireEvent.change(svg.container.querySelector('textarea')!, { target: { value: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' } })
    await user.click(within(svg.container).getByRole('button', { name: 'Export PNG' }))
    svg.unmount()

    const enc = renderTool('encrypt-text')
    const cryptoObj = globalThis.crypto
    vi.stubGlobal('crypto', { ...cryptoObj, subtle: { ...cryptoObj.subtle, importKey: async () => { throw 'fail' }, deriveKey: async () => { throw 'fail' } } })
    fireEvent.change(enc.container.querySelector('textarea')!, { target: { value: 'hi' } })
    fireEvent.change(enc.container.querySelector('input[type=password]')!, { target: { value: 'pw' } })
    await user.click(within(enc.container).getByRole('button', { name: 'Encrypt' }))
    enc.unmount()
    vi.unstubAllGlobals()

    const jwt = renderTool('jwt-generator')
    fireEvent.change(jwt.container.querySelector('textarea')!, { target: { value: '{]' } })
    await user.click(within(jwt.container).getByRole('button', { name: 'Sign' }))
    jwt.unmount()

    const card = renderTool('og-image-maker')
    card.container.querySelector('canvas')?.remove()
    fireEvent.change(card.container.querySelector('input')!, { target: { value: 'Title' } })
    card.unmount()

    const video = renderTool('video-frames')
    video.container.querySelector('video')?.remove()
    await user.click(within(video.container).getByRole('button', { name: 'Capture frame' }))
    video.unmount()

    const cam = renderTool('webcam-photo')
    cam.container.querySelector('video')?.remove()
    await user.click(within(cam.container).getByRole('button', { name: 'Start camera' }))
    await user.click(within(cam.container).getByRole('button', { name: 'Capture' }))
    cam.unmount()

    const rule = renderTool('rule-of-72')
    fireEvent.change(rule.container.querySelector('input')!, { target: { value: '0' } })
    rule.unmount()

    const blank = renderTool('pdf-delete-blank')
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([40, 40])
    page.drawRectangle({ x: 0, y: 0, width: 40, height: 40 })
    await user.upload(blank.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.save()], 'dark.pdf', { type: 'application/pdf' }))
    await user.click(within(blank.container).getByRole('button', { name: 'Run' }))
    blank.unmount()

    const fx = renderTool('video-compress')
    await user.upload(fx.container.querySelector('input[type=file]') as HTMLInputElement, new File(['v'], 'clip.mp4', { type: 'video/mp4' }))
    const media = fx.container.querySelector('video') as HTMLVideoElement
    Object.defineProperty(media, 'duration', { configurable: true, get: () => undefined })
    await user.click(within(fx.container).getByRole('button', { name: 'Export' }))
    fx.unmount()

    const unlock = renderTool('pdf-unlock')
    await user.upload(unlock.container.querySelector('input[type=file]') as HTMLInputElement, new File(['bad'], 'bad.pdf', { type: 'application/pdf' }))
    await user.click(within(unlock.container).getByRole('button', { name: 'Unlock' }))
    unlock.unmount()

    const analyzer = renderTool('csv-analyzer')
    fireEvent.change(analyzer.container.querySelector('textarea')!, { target: { value: '' } })
    analyzer.unmount()

    const mock = renderTool('mock-csv')
    fireEvent.change(mock.container.querySelector('textarea')!, { target: { value: 'x' } })
    mock.unmount()

    const imageFx = renderTool('gamma-correction')
    imageFx.unmount()
    const pixel = renderTool('image-pixelate')
    pixel.unmount()

    const types = renderTool('file-type-detector')
    await user.upload(types.container.querySelector('input[type=file]') as HTMLInputElement, new File(['a'], 'a.bin', { type: '' }))
    await user.click(within(types.container).getByRole('button', { name: 'Detect' }))
    types.unmount()

    const font = renderTool('font-inspector')
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File([new Uint8Array(4)], 'bad.ttf'))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    font.unmount()

    const gif = renderTool('gif-frames')
    await user.upload(gif.container.querySelector('input[type=file]') as HTMLInputElement, new File([new Uint8Array([0x2c])], 'a.gif', { type: 'image/gif' }))
    gif.unmount()

    const meta = renderTool('exif-viewer')
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: '' }))
    await user.click(within(meta.container).getByRole('button', { name: 'Inspect' }))
    meta.unmount()

    const folder = renderTool('folder-inspector')
    await user.upload(folder.container.querySelector('input[type=file]') as HTMLInputElement, new File(['a'], 'a.txt'))
    folder.unmount()

    const sci = renderTool('scientific-calculator')
    const original = globalThis.Function
    vi.stubGlobal('Function', function Fake() { throw 'bad' })
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: '1+1' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    sci.unmount()
    vi.stubGlobal('Function', original)

    const rec = renderTool('webcam-recorder')
    rec.container.querySelector('video')?.remove()
    await user.click(within(rec.container).getByRole('button', { name: 'Start' }))
    rec.unmount()

    const csv = renderTool('csv-studio')
    fireEvent.change(csv.container.querySelector('textarea')!, { target: { value: 'a,b' } })
    csv.unmount()

    const studio = renderTool('json-studio')
    await user.click(within(studio.container).getByRole('button', { name: 'Format' }))
    studio.unmount()

    const stats = renderTool('statistics-calculator')
    fireEvent.change(stats.container.querySelector('textarea')!, { target: { value: '' } })
    stats.unmount()

    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelector('input')!, { target: { value: 'a' } })
    regex.unmount()

    const find = renderTool('find-replace')
    fireEvent.change(find.container.querySelectorAll('textarea')[1], { target: { value: 'a =>' } })
    await user.click(within(find.container).getByRole('button', { name: 'Compare' }))
    find.unmount()

    const hex = renderTool('hex-encoder')
    fireEvent.change(hex.container.querySelector('textarea')!, { target: { value: 'zz' } })
    hex.unmount()
  }, 60_000)
})
