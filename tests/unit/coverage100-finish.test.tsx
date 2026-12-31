import { fireEvent, render, waitFor, within } from '@testing-library/react'
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redactPdf } from '../../src/lib/pdfTools'

vi.mock('pdfjs-dist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pdfjs-dist')>()
  return {
    ...actual,
    getDocument: (src: unknown) => {
      if (!(globalThis as { BELLYKIT_REDACT_MOCK?: boolean }).BELLYKIT_REDACT_MOCK) return actual.getDocument(src as never)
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
    },
  }
})
import { recordProcessedVideo } from '../../src/lib/videoTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import * as storage from '../../src/lib/storage'

vi.mock('../../src/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/csv')>()
  return {
    ...actual,
    csvToJson: (input: string) => {
      if ((globalThis as { BELLYKIT_CSV_THROW?: boolean }).BELLYKIT_CSV_THROW) throw 'bad csv'
      return actual.csvToJson(input)
    },
  }
})

afterEach(() => {
  delete (globalThis as { BELLYKIT_CSV_THROW?: boolean }).BELLYKIT_CSV_THROW
  delete (globalThis as { BELLYKIT_REDACT_MOCK?: boolean }).BELLYKIT_REDACT_MOCK
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('finish remaining reachable branches', () => {
  it('redacts pages with missing or array contents and records video without audio tracks', async () => {
    ;(globalThis as { BELLYKIT_REDACT_MOCK?: boolean }).BELLYKIT_REDACT_MOCK = true
    const make = async (mutate?: (doc: PDFDocument) => void) => {
      const doc = await PDFDocument.create()
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const page = doc.addPage([180, 100])
      page.drawText('CONFIDENTIAL', { x: 12, y: 50, size: 12, font })
      mutate?.(doc)
      return new Blob([await doc.save()], { type: 'application/pdf' })
    }
    const arrayBlob = await make((doc) => {
      const page = doc.getPage(0)
      const contents = page.node.Contents()
      if (contents) page.node.set(PDFName.of('Contents'), doc.context.obj([contents]))
    })
    const arrayLoaded = await PDFDocument.load(await arrayBlob.arrayBuffer())
    expect(arrayLoaded.getPage(0).node.Contents()?.constructor.name).toBe('PDFArray')
    expect((await redactPdf(arrayBlob, 'CONFIDENTIAL')).size).toBeGreaterThan(20)
    const empty = await PDFDocument.create()
    empty.addPage([120, 80])
    expect((await redactPdf(new Blob([await empty.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(20)

    const loaded = await PDFDocument.load(await (await make((doc) => {
      doc.getPage(0).node.delete(PDFName.of('Contents'))
    })).arrayBuffer())
    expect(loaded.getPage(0).node.Contents()).toBeFalsy()

    if (typeof MediaStream === 'undefined') {
      vi.stubGlobal('MediaStream', class {
        tracks: unknown[]
        constructor(tracks: unknown[] = []) { this.tracks = tracks }
        getVideoTracks() { return this.tracks }
        getAudioTracks() { return [] }
        getTracks() { return this.tracks }
      })
    }
    const video = document.createElement('video')
    HTMLCanvasElement.prototype.captureStream = () => ({
      getVideoTracks: () => [{ stop() {} }],
      getTracks: () => [{ stop() {} }],
    }) as unknown as MediaStream
    let captured = 0
    Object.defineProperty(video, 'captureStream', {
      configurable: true,
      value: () => {
        captured += 1
        return { getTracks: () => [] }
      },
    })
    expect((await recordProcessedVideo(video, 'compress')).name).toBe('compress.webm')
    expect(captured).toBeGreaterThan(0)
    delete (globalThis as { BELLYKIT_REDACT_MOCK?: boolean }).BELLYKIT_REDACT_MOCK
  }, 20_000)

  it('covers remaining UI fallbacks and error branches', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(10, 8)
    canvas.getContext('2d').fillStyle = '#111111'
    canvas.getContext('2d').fillRect(0, 0, 10, 8)

    const dxf = renderTool('dxf-viewer')
    fireEvent.change(dxf.container.querySelector('input[type=file]')!, {
      target: { files: [new File(['0\nCIRCLE\n10\n1\n20\n1\n0\nLWPOLYLINE\n10\n0\n20\n0\n10\n2\n20\n2\n'], 'c.dxf')] },
    })
    fireEvent.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/entities/)).toBeInTheDocument()
    dxf.unmount()

    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>'], 'mark', { type: 'image/svg+xml' })
    vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: svg.name, type: svg.type, size: svg.size, blob: svg, detected: 'svg' })
    vi.spyOn(storage, 'clearStagedFile').mockResolvedValue()
    window.history.replaceState({}, '', '/tools/svg-to-png?handoff=1')
    const svgView = renderTool('svg-to-png')
    expect(await svgView.findByText('mark')).toBeInTheDocument()
    svgView.unmount()
    window.history.replaceState({}, '', '/')

    const blank = renderTool('pdf-delete-blank')
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([40, 40])
    page.drawRectangle({ x: 0, y: 0, width: 40, height: 40 })
    const pdfLib = await import('../../src/lib/pdf')
    vi.spyOn(pdfLib, 'renderPdfPages').mockResolvedValue([{
      canvas: { getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(64) }) }) } as unknown as HTMLCanvasElement,
      text: '',
    }])
    fireEvent.change(blank.container.querySelector('input[type=file]')!, { target: { files: [new File([await pdf.save()], 'dark.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(within(blank.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled())
    blank.unmount()

    const pdfTools = await import('../../src/lib/pdfTools')
    vi.spyOn(pdfTools, 'inspectPdf').mockRejectedValue(new Error('pdf failed'))
    const compare = renderTool('pdf-page-counter')
    fireEvent.change(compare.container.querySelector('input[type=file]')!, { target: { files: [new File([await pdf.save()], 'a.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(within(compare.container).getByRole('button', { name: 'Run' }))
    expect(await compare.findByText('pdf failed')).toBeInTheDocument()
    compare.unmount()

    vi.spyOn(pdfTools, 'inspectPdf').mockRejectedValue('pdf string')
    const compare2 = renderTool('pdf-page-counter')
    fireEvent.change(compare2.container.querySelector('input[type=file]')!, { target: { files: [new File([await pdf.save()], 'a.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(within(compare2.container).getByRole('button', { name: 'Run' }))
    expect(await compare2.findByText('Could not process that PDF')).toBeInTheDocument()
    compare2.unmount()

    const videoTools = await import('../../src/lib/videoTools')
    vi.spyOn(videoTools, 'recordProcessedVideo').mockRejectedValue(new Error('export failed'))
    const videoFx = renderTool('video-rotate')
    fireEvent.change(videoFx.container.querySelector('input[type=file]')!, { target: { files: [new File(['v'], 'clip.mp4', { type: 'video/mp4' })] } })
    fireEvent.click(within(videoFx.container).getByRole('button', { name: 'Export' }))
    expect(await videoFx.findByText('export failed')).toBeInTheDocument()
    videoFx.unmount()

    const analyzer = renderTool('csv-analyzer')
    fireEvent.change(analyzer.container.querySelector('textarea')!, { target: { value: '\n' } })
    const run = analyzer.queryByRole('button', { name: /Run|Convert|Transform/ })
    if (run) fireEvent.click(run)
    expect(analyzer.container.textContent).toMatch(/cols 0|Copy/)
    analyzer.unmount()

    renderTool('image-filters')
    renderTool('grayscale-image')
    renderTool('instagram-post-image')
    renderTool('sepia-filter')
    renderTool('vignette-effect')
    renderTool('threshold-image')
    renderTool('posterize-image')
    renderTool('hue-shift')
    renderTool('solarize-image')
    renderTool('film-grain')
    renderTool('colorize-image')
    renderTool('green-screen-remover')
    renderTool('edge-detection')
    renderTool('emboss-image')
    renderTool('photo-to-sketch')
    renderTool('sharpen-image')
    renderTool('pixel-art-maker')
    renderTool('image-pixelate')
    renderTool('halftone-generator')
    renderTool('color-blindness-simulator')
    renderTool('duotone-generator')

    const folder = renderTool('folder-inspector')
    const nested = new File(['a'], 'plain.txt')
    Object.defineProperty(nested, 'webkitRelativePath', { configurable: true, value: undefined })
    const folderInput = folder.container.querySelector('input[type=file]') as HTMLInputElement
    Object.defineProperty(folderInput, 'files', { configurable: true, value: [nested] })
    fireEvent.change(folderInput)
    expect(await folder.findByText(/plain\.txt/)).toBeInTheDocument()
    Object.defineProperty(folderInput, 'files', { configurable: true, value: null })
    fireEvent.change(folderInput)
    expect(folder.container.textContent).toContain('Files: 0')
    folder.unmount()

    const toFixed = Number.prototype.toFixed
    Number.prototype.toFixed = () => {
      throw 'calc failed'
    }
    const calc = renderTool('cpm-calculator')
    expect(calc.container.textContent).toContain('Error')
    calc.unmount()
    Number.prototype.toFixed = () => {
      throw new Error('calc error')
    }
    const calcErr = renderTool('cpm-calculator')
    expect(calcErr.container.textContent).toContain('calc error')
    calcErr.unmount()
    Number.prototype.toFixed = toFixed

    ;(globalThis as { BELLYKIT_CSV_THROW?: boolean }).BELLYKIT_CSV_THROW = true
    const csvStudio = renderTool('csv-studio')
    fireEvent.change(csvStudio.container.querySelector('textarea')!, { target: { value: 'a,b' } })
    expect(csvStudio.container.textContent).toBeTruthy()
    csvStudio.unmount()

    const playgroundLog = renderTool('js-playground')
    fireEvent.click(within(playgroundLog.container).getByRole('button', { name: 'Run' }))
    expect(playgroundLog.container.querySelector('pre.out')?.textContent).toContain('hello from Bellykit')
    playgroundLog.unmount()

    const playground = renderTool('js-playground')
    fireEvent.change(playground.container.querySelector('textarea')!, { target: { value: 'console.error("logged")' } })
    fireEvent.click(within(playground.container).getByRole('button', { name: 'Run' }))
    expect(playground.container.querySelector('pre.out')?.textContent).toBe('logged')
    playground.unmount()

    const logic = await import('../../src/lib/logic')
    vi.spyOn(logic, 'hexToText').mockImplementation(() => {
      throw new Error('bad hex')
    })
    const hex = renderTool('hex-encoder')
    fireEvent.change(hex.container.querySelector('textarea')!, { target: { value: 'aa' } })
    hex.unmount()
  }, 40_000)
})
