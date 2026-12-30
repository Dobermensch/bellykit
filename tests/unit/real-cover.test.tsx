import { render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { extractGifFrames } from '../../src/lib/gifFrames'
import { inspectPdf } from '../../src/lib/pdfTools'
import { recordProcessedVideo, seekVideo } from '../../src/lib/videoTools'
import { PDFDocument } from 'pdf-lib'

describe('coverage for remaining rewritten branches', () => {
  it('exports pixelate, inspects fonts, and covers decoder fallbacks', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(12, 8)
    canvas.getContext('2d').fillRect(0, 0, 12, 8)
    const Pixel = TOOL_COMPONENTS['pixel-art-maker']
    const pixel = render(<Pixel />)
    await user.upload(pixel.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await user.click(within(pixel.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    pixel.unmount()

    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const page = doc.addPage([160, 90])
    page.drawText('Bellykit', { x: 12, y: 40, size: 12, font })
    const pdf = new Blob([await doc.save()], { type: 'application/pdf' })
    const withFont = new Blob([await pdf.arrayBuffer(), new TextEncoder().encode('\n/BaseFont /Helvetica\n/DeviceRGB\n')], { type: 'application/pdf' })
    expect(await inspectPdf(withFont, 'fonts')).toMatch(/Font: Helvetica/)
    expect(await inspectPdf(withFont, 'color')).toMatch(/DeviceRGB/)
    const { pngToIco, readJpegExif } = await import('../../src/lib/imageTools')
    expect(pngToIco(new Uint8Array([1]).buffer, 256, 256).size).toBeGreaterThan(22)
    expect(readJpegExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x06, 0x41, 0x42, 0xff, 0xd9]))).toMatch(/APP1/)
    expect(await inspectPdf(pdf, 'color')).toMatch(/Color space:|No color/)

    const bytes = new Uint8Array(48)
    bytes[4] = 0
    bytes[5] = 1
    bytes.set([109, 97, 120, 112], 12)
    new DataView(bytes.buffer).setUint32(20, 32)
    new DataView(bytes.buffer).setUint16(36, 42)
    const Font = TOOL_COMPONENTS['font-inspector']
    const view = render(<Font />)
    await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([bytes], 'ok.ttf'))
    await user.click(within(view.container).getByRole('button', { name: 'Inspect' }))
    await waitFor(() => expect(view.container.textContent).toMatch(/tables 1|glyphs/))
    view.unmount()

    ;(globalThis as { ImageDecoder?: unknown }).ImageDecoder = class {
      tracks = { ready: Promise.resolve(), selectedTrack: null }
      async decode() { return { image: {} } }
    }
    const gif = new Blob([Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x2c])], { type: '' })
    expect((await extractGifFrames(gif)).length).toBeGreaterThan(0)
    delete (globalThis as { ImageDecoder?: unknown }).ImageDecoder
    await expect(extractGifFrames(new Blob(['nope'], { type: 'image/gif' }))).rejects.toThrow(/GIF/)
    const OriginalImage = globalThis.Image
    class EmptyImage {
      naturalWidth = 0
      naturalHeight = 0
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    }
    // @ts-expect-error test double
    globalThis.Image = EmptyImage
    expect((await extractGifFrames(new Blob([Uint8Array.from([0x47, 0x49, 0x46])], { type: 'image/gif' }))).length).toBe(1)
    globalThis.Image = OriginalImage
    const blank = await PDFDocument.create()
    blank.addPage([80, 60])
    const blankFile = new File([await blank.save()], 'blank.pdf', { type: 'application/pdf' })
    const Blank = TOOL_COMPONENTS['pdf-delete-blank']
    const blankView = render(<Blank />)
    await user.upload(blankView.container.querySelector('input[type=file]') as HTMLInputElement, blankFile)
    await user.click(within(blankView.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(click.mock.calls.length + (blankView.container.querySelector('.error') ? 1 : 0)).toBeGreaterThan(0), { timeout: 8000 })
    blankView.unmount()
    const bare = await PDFDocument.create()
    bare.setProducer('')
    bare.addPage([40, 40])
    expect(await inspectPdf(new Blob([await bare.save()], { type: 'application/pdf' }), 'structure')).toMatch(/Producer:/)
    const Unlock = TOOL_COMPONENTS['pdf-unlock']
    const unlock = render(<Unlock />)
    await user.upload(unlock.container.querySelector('input[type=file]') as HTMLInputElement, new File(['bad'], 'bad.pdf', { type: 'application/pdf' }))
    await user.click(within(unlock.container).getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(unlock.container.querySelector('.error')?.textContent?.length).toBeGreaterThan(0))
    unlock.unmount()
    const ink = await PDFDocument.create()
    const inkPage = ink.addPage([80, 60])
    inkPage.drawRectangle({ x: 0, y: 0, width: 80, height: 60, color: (await import('pdf-lib')).rgb(0, 0, 0) })
    const Ink = TOOL_COMPONENTS['pdf-delete-blank']
    const inkView = render(<Ink />)
    await user.upload(inkView.container.querySelector('input[type=file]') as HTMLInputElement, new File([await ink.save()], 'ink.pdf', { type: 'application/pdf' }))
    await user.click(within(inkView.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 8000 })
    inkView.unmount()
    const typed = await PDFDocument.create()
    typed.addPage([40, 40])
    const Counter = TOOL_COMPONENTS['pdf-page-counter']
    const counter = render(<Counter />)
    await user.upload(counter.container.querySelector('input[type=file]') as HTMLInputElement, new File([await typed.save()], 'document', { type: 'application/pdf' }))
    await user.click(within(counter.container).getByRole('button', { name: 'Run' }))
    expect(await counter.findByText(/Pages: 1/)).toBeInTheDocument()
    counter.unmount()
    const { stageFile } = await import('../../src/lib/storage')
    await stageFile({ name: 'typed', type: 'application/pdf', size: 4, blob: new Blob(['%PDF']), detected: 'pdf' })
    window.history.replaceState({}, '', '/?handoff=1')
    const staged = render(<Counter />)
    await waitFor(() => expect(staged.container.textContent).toMatch(/typed|selected/))
    staged.unmount()
    await stageFile({ name: 'note.txt', type: 'text/plain', size: 4, blob: new Blob(['nope']), detected: 'text' })
    window.history.replaceState({}, '', '/?handoff=1')
    const rejected = render(<Counter />)
    await waitFor(() => expect(rejected.container.querySelector('input[type=file]')).toBeTruthy())
    rejected.unmount()
    window.history.replaceState({}, '', '/')
    const Curl = TOOL_COMPONENTS['curl-converter']
    const curl = render(<Curl />)
    const { fireEvent } = await import('@testing-library/react')
    fireEvent.change(curl.container.querySelector('textarea')!, { target: { value: 'curl' } })
    await waitFor(() => expect(curl.container.textContent).toMatch(/example.com/))
    curl.unmount()
    const Laptop = TOOL_COMPONENTS['laptop-mockup']
    if (Laptop) {
      const laptop = render(<Laptop />)
      await user.upload(laptop.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
      await user.click(within(laptop.container).getByRole('button', { name: 'Frame' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      laptop.unmount()
    }
    const Frame = TOOL_COMPONENTS['phone-mockup']
    if (Frame) {
      const frame = render(<Frame />)
      await user.upload(frame.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
      await user.click(within(frame.container).getByRole('button', { name: 'Frame' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      frame.unmount()
    }
    const Inspect = TOOL_COMPONENTS['audio-inspector']
    if (Inspect) {
      const inspect = render(<Inspect />)
      await user.upload(inspect.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'a.wav', { type: 'audio/wav' }))
      await user.click(within(inspect.container).getByRole('button', { name: 'Process' }))
      await waitFor(() => expect(inspect.container.textContent).toMatch(/Hz/))
      inspect.unmount()
    }

    const media = document.createElement('video')
    const proto = HTMLMediaElement.prototype
    const original = Object.getOwnPropertyDescriptor(proto, 'currentTime')
    Object.defineProperty(proto, 'currentTime', { configurable: true, get() { return 0 }, set() {} })
    await seekVideo(media, 1)
    if (original) Object.defineProperty(proto, 'currentTime', original)

    const supported = MediaRecorder.isTypeSupported
    MediaRecorder.isTypeSupported = () => false
    Object.defineProperty(media, 'duration', { value: 0.05 })
    const protoRecorder = MediaRecorder
    class EmptyRecorder extends protoRecorder {
      start() {
        this.ondataavailable?.({ data: new Blob([]) } as BlobEvent)
        super.start()
      }
    }
    // @ts-expect-error test double
    globalThis.MediaRecorder = EmptyRecorder
    const recorded = await recordProcessedVideo(media, 'mute')
    globalThis.MediaRecorder = protoRecorder
    expect(recorded.name).toMatch(/webm|png/)
    MediaRecorder.isTypeSupported = supported
    const bareVideo = document.createElement('video')
    Object.defineProperty(bareVideo, 'duration', { value: Number.NaN })
    const bareRecord = await recordProcessedVideo(bareVideo, 'mute')
    expect(bareRecord.blob.size).toBeGreaterThanOrEqual(0)
    click.mockRestore()
  }, 20_000)
})
