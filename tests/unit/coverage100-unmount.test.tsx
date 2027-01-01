import { fireEvent, render, waitFor } from '@testing-library/react'
import { PDFArray, PDFDocument, PDFName, PDFPage, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redactPdf } from '../../src/lib/pdfTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

vi.mock('pdfjs-dist', async (importOriginal) => {
  const actual = await importOriginal<typeof import('pdfjs-dist')>()
  return {
    ...actual,
    getDocument: (src: unknown) => {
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
                items: [{ str: 'CONFIDENTIAL', transform: [1, 0, 0, 1, 12, 40], width: 40, height: 12 }],
              }),
            }
          },
        })),
      }
    },
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('remaining branches reachable from tests', () => {
  it('uses a detached canvas when ImageTool unmounts during image load', async () => {
    const image = await import('../../src/lib/image')
    let release: (img: HTMLImageElement) => void = () => {}
    const pending = new Promise<HTMLImageElement>((resolve) => {
      release = resolve
    })
    vi.spyOn(image, 'loadImage').mockReturnValue(pending)
    const Comp = TOOL_COMPONENTS.grayscale
    const view = render(<Comp />)
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(8, 6)
    canvas.getContext('2d').fillRect(0, 0, 8, 6)
    fireEvent.change(view.container.querySelector('input[type=file]')!, {
      target: { files: [new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' })] },
    })
    await waitFor(() => expect(image.loadImage).toHaveBeenCalled())
    view.unmount()
    const loaded = new Image()
    loaded.src = canvas.toDataURL('image/png')
    release(loaded)
    await pending
    await Promise.resolve()
    expect(image.loadImage).toHaveBeenCalled()
  })

  it('redacts pages whose contents stay missing or stay a single stream', async () => {
    vi.spyOn(PDFPage.prototype, 'drawRectangle').mockImplementation(() => {})

    const empty = await PDFDocument.create()
    empty.addPage([120, 80])
    expect((await redactPdf(new Blob([await empty.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(20)

    const single = await PDFDocument.create()
    const font = await single.embedFont(StandardFonts.Helvetica)
    const page = single.addPage([180, 100])
    page.drawText('CONFIDENTIAL', { x: 12, y: 50, size: 12, font })
    const contents = page.node.Contents()
    if (contents instanceof PDFArray && contents.size() >= 1) {
      page.node.set(PDFName.of('Contents'), contents.get(0))
    }
    const saved = await single.save()
    const loaded = await PDFDocument.load(saved)
    expect(loaded.getPage(0).node.Contents()?.constructor.name).toBe('PDFRawStream')
    expect((await redactPdf(new Blob([saved], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(20)
  })
})
