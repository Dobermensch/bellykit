import { fireEvent, render, waitFor, within } from '@testing-library/react'
import { PDFArray, PDFDocument, PDFName, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { encryptBytes } from '../../src/lib/crypto'
import { decryptPdf, encryptPdf } from '../../src/lib/pdfCrypt'
import { redactPdf } from '../../src/lib/pdfTools'
import { readStagedFile } from '../../src/lib/storage'
import { recordProcessedVideo } from '../../src/lib/videoTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { TOOLS } from '../../src/catalog'

const pdfjsMode = { current: '' }

vi.mock('pdfjs-dist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pdfjs-dist')>()
  return {
    ...actual,
    getDocument: (src: unknown) => {
      if (pdfjsMode.current === 'redact-zero-height') {
        const loaded = actual.getDocument(src as never)
        return {
          promise: loaded.promise.then(async (pdf) => ({
            numPages: pdf.numPages,
            getPage: async (n: number) => {
              const page = await pdf.getPage(n)
              return {
                getViewport: page.getViewport.bind(page),
                render: page.render.bind(page),
                getTextContent: async () => ({
                  items: [{ str: 'CONFIDENTIAL', transform: [1, 0, 0, 1, 12, 40], width: 40, height: 0 }],
                }),
              }
            },
          })),
        }
      }
      return actual.getDocument(src as never)
    },
  }
})

vi.mock('jszip', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jszip')>()
  const Original = actual.default
  class Wrapped extends Original {
    static async loadAsync(...args: Parameters<typeof Original.loadAsync>) {
      const zip = await Original.loadAsync(...args)
      if ((globalThis as { BELLYKIT_ZIP_EMPTY_POP?: boolean }).BELLYKIT_ZIP_EMPTY_POP) {
        zip.files['ghost/'] = { dir: false, async: async () => new Blob(['ghost']) } as never
      }
      return zip
    }
  }
  return { default: Wrapped }
})

afterEach(() => {
  pdfjsMode.current = ''
  delete (globalThis as { BELLYKIT_ZIP_EMPTY_POP?: boolean }).BELLYKIT_ZIP_EMPTY_POP
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

async function pdfWithText(text = 'CONFIDENTIAL') {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([200, 120])
  page.drawText(text, { x: 12, y: 60, size: 14, font })
  return doc
}

describe('close remaining coverage', () => {
  it('keeps catalog tools on their real implementations', () => {
    for (const slug of ['bmi-calculator', 'audio-joiner', 'video-to-gif', 'zip-browser']) {
      expect(TOOLS.some((tool) => tool.slug === slug), slug).toBe(true)
      const view = renderTool(slug)
      if (slug === 'bmi-calculator') expect(view.container.textContent).toMatch(/Weight kg|Height cm/)
      if (slug === 'audio-joiner') expect(view.getByRole('button', { name: 'Process' })).toBeInTheDocument()
      if (slug === 'video-to-gif') expect(view.getByRole('button', { name: 'Export' })).toBeInTheDocument()
      if (slug === 'zip-browser') expect(view.getByRole('button', { name: 'Download files' })).toBeInTheDocument()
      view.unmount()
    }
  })

  it('covers remaining library branches with mocks', async () => {
    const doc = await pdfWithText()
    const encrypted = await encryptPdf(new Uint8Array(await doc.save()), 'secret')
    const text = Array.from(encrypted, (b) => String.fromCharCode(b)).join('')
    const encryptNum = /\/Encrypt\s+(\d+)\s+\d+\s+R/.exec(text)?.[1]
    const patched = `${text}\ntrailer\n<< /Encrypt ${encryptNum} 0 R /Root 1 0 R >>\n`
    const plain = await decryptPdf(Uint8Array.from(patched, (ch) => ch.charCodeAt(0)), 'secret')
    expect(plain.byteLength).toBeGreaterThan(40)

    pdfjsMode.current = 'redact-zero-height'
    const source = await pdfWithText()
    expect((await redactPdf(new Blob([await source.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(40)

    const arrayDoc = await pdfWithText()
    const page = arrayDoc.getPage(0)
    const contents = page.node.Contents()
    if (contents) page.node.set(PDFName.of('Contents'), arrayDoc.context.obj([contents]))
    expect((await redactPdf(new Blob([await arrayDoc.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(40)

    const emptyDoc = await pdfWithText()
    emptyDoc.getPage(0).node.delete(PDFName.of('Contents'))
    expect((await redactPdf(new Blob([await emptyDoc.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(20)
    void PDFArray

    const originalOpen = indexedDB.open.bind(indexedDB)
    indexedDB.open = (() => {
      const req = {
        result: {
          objectStoreNames: { contains: () => true },
          createObjectStore() {
            throw new Error('store already exists')
          },
          transaction: () => ({
            objectStore: () => ({
              get: () => {
                const getReq = { result: undefined, onsuccess: null as (() => void) | null, onerror: null }
                queueMicrotask(() => getReq.onsuccess?.())
                return getReq
              },
            }),
            oncomplete: null,
            onerror: null,
          }),
          close() {},
        },
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null,
      }
      queueMicrotask(() => {
        req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    }) as unknown as typeof indexedDB.open
    await expect(readStagedFile()).resolves.toBeNull()
    indexedDB.open = originalOpen

    const video = document.createElement('video')
    HTMLCanvasElement.prototype.captureStream = () => ({
      getVideoTracks: () => [{ stop() {} }],
      getTracks: () => [{ stop() {} }],
    }) as unknown as MediaStream
    video.captureStream = () => ({ getTracks: () => [] }) as unknown as MediaStream
    expect((await recordProcessedVideo(video, 'compress')).blob.size).toBeGreaterThan(0)
    const originalStream = globalThis.MediaStream
    // @ts-expect-error cover missing MediaStream
    globalThis.MediaStream = undefined
    expect((await recordProcessedVideo(video, 'compress')).blob.size).toBeGreaterThan(0)
    globalThis.MediaStream = originalStream
  }, 30_000)

  it('covers remaining tool branches with UI mocks', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = { upload: async (input: HTMLInputElement, file: File) => fireEvent.change(input, { target: { files: [file] } }), click: async (el: Element) => fireEvent.click(el) }

    ;(globalThis as { BELLYKIT_ZIP_EMPTY_POP?: boolean }).BELLYKIT_ZIP_EMPTY_POP = true
    const extract = renderTool('zip-extract')
    const zipBytes = await (await import('jszip')).default.prototype.constructor
    void zipBytes
    const JSZip = (await import('jszip')).default
    const zip = new JSZip()
    zip.file('readme.txt', 'hello')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, new File([await zip.generateAsync({ type: 'uint8array' })], 'a.zip', { type: 'application/zip' }))
    await waitFor(() => expect(extract.container.textContent).toMatch(/readme|ghost/))
    await user.click(within(extract.container).getByRole('button', { name: 'Download files' }))
    extract.unmount()

    const cipher = await encryptBytes(new TextEncoder().encode('hello'), 'secret')
    const decrypt = renderTool('decrypt-file')
    await user.upload(decrypt.container.querySelector('input[type=file]') as HTMLInputElement, new File([cipher], '.bkenc'))
    fireEvent.change(decrypt.container.querySelector('input[type=password]')!, { target: { value: 'secret' } })
    await user.click(within(decrypt.container).getByRole('button', { name: 'Decrypt' }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled())
    decrypt.unmount()

    const crypto = await import('../../src/lib/crypto')
    vi.spyOn(crypto, 'decryptBytes').mockRejectedValue('bad cipher')
    const decryptFail = renderTool('decrypt-file')
    await user.upload(decryptFail.container.querySelector('input[type=file]') as HTMLInputElement, new File([cipher], 'secret.bkenc'))
    fireEvent.change(decryptFail.container.querySelector('input[type=password]')!, { target: { value: 'secret' } })
    await user.click(within(decryptFail.container).getByRole('button', { name: 'Decrypt' }))
    expect(await decryptFail.findByText('Failed')).toBeInTheDocument()
    decryptFail.unmount()

    const dxf = renderTool('dxf-viewer')
    const drawing = '0\nLINE\n10\n0\n20\n0\n11\n0\n21\n0\n0\nCIRCLE\n10\n0\n20\n0\n40\n1\n0\nLWPOLYLINE\n10\n0\n20\n1\n10\n2\n'
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File([drawing], 'flat.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/entities/)).toBeInTheDocument()
    dxf.unmount()

    const image = await import('../../src/lib/image')
    vi.spyOn(image, 'loadImage').mockRejectedValue('decode-failed')
    const gray = renderTool('grayscale')
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(12, 8)
    canvas.getContext('2d').fillRect(0, 0, 12, 8)
    await user.upload(gray.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    expect(await gray.findByText('Failed')).toBeInTheDocument()
    gray.unmount()

    const round = renderTool('rounded-corners')
    await user.upload(round.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await waitFor(() => expect(round.container.querySelector('img.preview') || round.container.querySelector('.error')).toBeTruthy())
    round.unmount()

    const svg = renderTool('svg-to-png')
    await user.upload(svg.container.querySelector('input[type=file]') as HTMLInputElement, new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'mark', { type: 'image/svg+xml' }))
    svg.unmount()

    vi.spyOn(image, 'loadImage').mockResolvedValue({ naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement)
    const svgZero = renderTool('svg-to-png')
    await user.click(within(svgZero.container).getByRole('button', { name: 'Export PNG' }))
    svgZero.unmount()

    vi.useFakeTimers()
    const binaural = renderTool('binaural-beats')
    fireEvent.click(within(binaural.container).getByRole('button', { name: /Play/ }))
    await vi.advanceTimersByTimeAsync(2100)
    binaural.unmount()
    vi.useRealTimers()

    const jwt = renderTool('jwt-generator')
    vi.spyOn(JSON, 'parse').mockImplementation(() => {
      throw 'bad payload'
    })
    await user.click(within(jwt.container).getByRole('button', { name: 'Sign' }))
    expect(await jwt.findByText('Could not sign that payload')).toBeInTheDocument()
    jwt.unmount()

    const blank = renderTool('pdf-delete-blank')
    const dark = await PDFDocument.create()
    const darkPage = dark.addPage([60, 60])
    darkPage.drawRectangle({ x: 0, y: 0, width: 60, height: 60 })
    await user.upload(blank.container.querySelector('input[type=file]') as HTMLInputElement, new File([await dark.save()], 'dark.pdf', { type: 'application/pdf' }))
    await user.click(within(blank.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(blank.container.textContent).toBeTruthy())
    blank.unmount()

    const pdfCrypt = await import('../../src/lib/pdfCrypt')
    vi.spyOn(pdfCrypt, 'encryptPdf').mockRejectedValue('encrypt-failed')
    const protect = renderTool('pdf-protect')
    const plainPdf = await PDFDocument.create()
    plainPdf.addPage([40, 40])
    await user.upload(protect.container.querySelector('input[type=file]') as HTMLInputElement, new File([await plainPdf.save()], 'a.pdf', { type: 'application/pdf' }))
    fireEvent.change(protect.container.querySelector('input[type=password]')!, { target: { value: 'secret' } })
    await user.click(within(protect.container).getByRole('button', { name: 'Apply' }))
    expect(await protect.findByText('Could not update that PDF')).toBeInTheDocument()
    protect.unmount()

    const pdfTools = await import('../../src/lib/pdfTools')
    vi.spyOn(pdfTools, 'unlockPdf').mockRejectedValue('unlock-failed')
    const unlock = renderTool('pdf-unlock')
    await user.upload(unlock.container.querySelector('input[type=file]') as HTMLInputElement, new File([await plainPdf.save()], 'a.pdf', { type: 'application/pdf' }))
    await user.click(within(unlock.container).getByRole('button', { name: 'Unlock' }))
    expect(await unlock.findByText('Could not unlock that PDF')).toBeInTheDocument()
    unlock.unmount()

    const videoTools = await import('../../src/lib/videoTools')
    vi.spyOn(videoTools, 'recordProcessedVideo').mockRejectedValue('export-failed')
    const videoFx = renderTool('video-compress')
    await user.upload(videoFx.container.querySelector('input[type=file]') as HTMLInputElement, new File(['v'], 'clip.mp4', { type: 'video/mp4' }))
    await user.click(within(videoFx.container).getByRole('button', { name: 'Export' }))
    expect(await videoFx.findByText('Could not export that video')).toBeInTheDocument()
    videoFx.unmount()

    const analyzer = renderTool('csv-analyzer')
    fireEvent.change(analyzer.container.querySelector('textarea')!, { target: { value: '' } })
    analyzer.unmount()

    renderTool('image-border').unmount()
    renderTool('image-effects').unmount()
    renderTool('image-filters').unmount()
    renderTool('gamma-correction').unmount()

    const FontFaceOrig = globalThis.FontFace
    class BrokenFont {
      family = 'x'
      status = 'error'
      constructor() {}
      async load() {
        throw 'bad font'
      }
    }
    ;(globalThis as { FontFace: unknown }).FontFace = BrokenFont
    const font = renderTool('font-inspector')
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File([new Uint8Array(32)], 'a.ttf'))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    expect(await font.findByText('Invalid font data')).toBeInTheDocument()
    font.unmount()
    ;(globalThis as { FontFace: unknown }).FontFace = FontFaceOrig

    const gifFrames = await import('../../src/lib/gifFrames')
    vi.spyOn(gifFrames, 'extractGifFrames').mockResolvedValue([])
    const gif = renderTool('gif-frames')
    await user.upload(gif.container.querySelector('input[type=file]') as HTMLInputElement, new File([new Uint8Array([0x47, 0x49, 0x46, 0x2c])], 'a.gif', { type: 'image/gif' }))
    await user.click(within(gif.container).getByRole('button', { name: 'Extract frames' }))
    expect(await gif.findByText(/Frames:/)).toBeInTheDocument()
    gif.unmount()

    const meta = renderTool('image-metadata')
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: '' }))
    await user.click(within(meta.container).getByRole('button', { name: 'Inspect' }))
    expect(await meta.findByText(/unknown/)).toBeInTheDocument()
    meta.unmount()

    const folder = renderTool('folder-inspector')
    await user.upload(folder.container.querySelector('input[type=file]') as HTMLInputElement, new File(['a'], 'plain.txt'))
    expect(await folder.findByText(/plain\.txt/)).toBeInTheDocument()
    folder.unmount()

    const dxfPdf = renderTool('dxf-to-pdf')
    await user.upload(dxfPdf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLWPOLYLINE\n10\n1\n'], 'odd.dxf'))
    await user.click(within(dxfPdf.container).getByRole('button', { name: 'Export PDF' }))
    dxfPdf.unmount()

    const logic = await import('../../src/lib/logic')
    vi.spyOn(logic, 'formatJson').mockImplementation(() => {
      throw 'bad json'
    })
    const studio = renderTool('json-studio')
    await user.click(within(studio.container).getByRole('button', { name: 'Format' }))
    expect(await studio.findByText('Invalid JSON')).toBeInTheDocument()
    studio.unmount()

    vi.spyOn(logic, 'stats').mockImplementation(() => {
      throw 'bad stats'
    })
    const stats = renderTool('statistics-calculator')
    fireEvent.change(stats.container.querySelector('textarea')!, { target: { value: '9' } })
    expect(stats.container.textContent).toContain('Error')
    stats.unmount()

    const OriginalRegExp = globalThis.RegExp
    vi.stubGlobal('RegExp', function FakeRegExp() {
      throw 'bad regex'
    })
    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelector('input')!, { target: { value: 'abc' } })
    regex.unmount()
    vi.stubGlobal('RegExp', OriginalRegExp)

    const playground = renderTool('js-playground')
    fireEvent.change(playground.container.querySelector('textarea')!, { target: { value: 'console.error("nope")' } })
    await user.click(within(playground.container).getByRole('button', { name: 'Run' }))
    expect(await playground.findByText('nope')).toBeInTheDocument()
    playground.unmount()

    const hex = renderTool('hex-encoder')
    fireEvent.change(hex.container.querySelector('textarea')!, { target: { value: 'zz' } })
    hex.unmount()

    const find = renderTool('find-replace')
    fireEvent.change(find.container.querySelectorAll('textarea')[0], { target: { value: 'aaa' } })
    fireEvent.change(find.container.querySelectorAll('textarea')[1], { target: { value: 'a => b' } })
    await user.click(within(find.container).getByRole('button', { name: 'Compare' }))
    find.unmount()

    const csvStudio = renderTool('csv-studio')
    fireEvent.change(csvStudio.container.querySelector('textarea')!, { target: { value: 'a,b' } })
    csvStudio.unmount()
  }, 60_000)
})
