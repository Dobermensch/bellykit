import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { readJpegExif } from '../../src/lib/imageTools'
import { inspectPdf, redactPdf, unlockPdf } from '../../src/lib/pdfTools'
import { extractGifFrames } from '../../src/lib/gifFrames'
import { PDFDocument } from 'pdf-lib'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

async function png(name = 'a.png') {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(16, 12)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#e07a3d'
  ctx.fillRect(0, 0, 16, 12)
  return new File([canvas.toBuffer('image/png')], name, { type: 'image/png' })
}

describe('remaining rewritten branches', () => {
  it('splits, compares, frames, and inspects files', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const a = await png()
    const b = await png('b.png')
    for (const slug of ['image-split', 'image-compare', 'contact-sheet', 'sprite-sheet-generator', 'screenshot-stitch-horizontal', 'screenshot-stitch-vertical', 'batch-rotate', 'batch-crop', 'batch-compress']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, [a, b])
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }
    for (const slug of ['browser-mockup', 'laptop-mockup', 'phone-mockup', 'window-frame']) {
      if (!TOOL_COMPONENTS[slug]) continue
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, a)
      await user.click(within(view.container).getByRole('button', { name: 'Frame' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }

    const dxf = renderTool('dxf-to-pdf')
    const dxfText = '0\nSECTION\n0\nLINE\n10\n0\n20\n0\n11\n10\n21\n10\n0\nCIRCLE\n10\n4\n20\n4\n40\n2\n0\nLWPOLYLINE\n10\n1\n20\n1\n10\n3\n20\n2\n0\nENDSEC\n'
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File([dxfText], 'part.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    dxf.unmount()

    const fontBytes = new Uint8Array(32)
    fontBytes[4] = 0
    fontBytes[5] = 1
    fontBytes.set([109, 97, 120, 112], 12)
    new DataView(fontBytes.buffer).setUint32(20, 28)
    new DataView(fontBytes.buffer).setUint16(32 - 2, 12)
    const font = renderTool('font-inspector')
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File([fontBytes], 'demo.ttf'))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    await waitFor(() => expect(font.container.textContent).toMatch(/tables|Invalid|loaded|family/))
    font.unmount()

    const folder = renderTool('folder-inspector')
    const input = folder.container.querySelector('input[type=file]') as HTMLInputElement
    await user.upload(input, new File(['hi'], 'note.txt'))
    expect(await folder.findByText(/Files: 1/)).toBeInTheDocument()
    folder.unmount()

    const sizes = renderTool('file-size-analyzer')
    await user.upload(sizes.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['abcd'], 'a.txt'), new File(['xy'], 'b.txt')])
    expect(await sizes.findByText(/Largest: a.txt/)).toBeInTheDocument()
    sizes.unmount()

    const same = renderTool('file-compare')
    await user.upload(same.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['abc'], 'a.txt'), new File(['abc'], 'b.txt')])
    await user.click(within(same.container).getByRole('button', { name: 'Compare' }))
    expect(await same.findByText(/Identical/)).toBeInTheDocument()
    same.unmount()

    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9])
    expect(readJpegExif(jpeg)).toMatch(/EXIF/)
    expect(readJpegExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0, 0]))).toMatch(/No EXIF/)

    const doc = await PDFDocument.create()
    doc.addPage([200, 100])
    const pdf = new Blob([await doc.save()], { type: 'application/pdf' })
    await expect(inspectPdf(pdf, 'compare')).rejects.toThrow(/second PDF/)
    expect((await redactPdf(pdf, '')).type).toBe('application/pdf')
    await expect(unlockPdf(new Blob(['nope']), 'x')).rejects.toThrow()

    const gifView = renderTool('gif-frames')
    const { encodeGif } = await import('../../src/lib/gif')
    const gif = await encodeGif([{ data: new Uint8ClampedArray(16).fill(40), width: 2, height: 2 } as ImageData])
    await user.upload(gifView.container.querySelector('input[type=file]') as HTMLInputElement, new File([gif], 'a.gif', { type: 'image/gif' }))
    await user.click(within(gifView.container).getByRole('button', { name: 'Extract frames' }))
    expect(await gifView.findByText(/Frames:/)).toBeInTheDocument()
    gifView.unmount()

    ;(globalThis as { ImageDecoder?: unknown }).ImageDecoder = class {
      tracks = { ready: Promise.resolve(), selectedTrack: { frameCount: 1 } }
      async decode() {
        return { image: { displayWidth: 2, displayHeight: 2, close() {} } }
      }
    }
    expect((await extractGifFrames(gif)).length).toBe(1)
    delete (globalThis as { ImageDecoder?: unknown }).ImageDecoder

    const sci = renderTool('scientific-calculator')
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: 'nope(' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    expect(await sci.findByText(/Invalid|Unsupported|Unexpected/)).toBeInTheDocument()
    sci.unmount()

    const cam = renderTool('webcam-recorder')
    await user.click(within(cam.container).getByRole('button', { name: 'Start' }))
    await user.click(within(cam.container).getByRole('button', { name: 'Stop' }))
    cam.unmount()
    click.mockRestore()
  }, 40_000)
})
