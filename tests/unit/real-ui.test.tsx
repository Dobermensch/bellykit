import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { applyNamedEffect, extractPalette, fitImage, readJpegExif, renderTextImage, stripImageMetadata } from '../../src/lib/imageTools'
import { flattenPdf, inspectPdf, redactPdf, unlockPdf } from '../../src/lib/pdfTools'
import { concatAudio, fadeAudio, processAudio, spectrogramCanvas } from '../../src/lib/audioFx'
import { captureVideoFrames, seekVideo } from '../../src/lib/videoTools'
import { extractGifFrames } from '../../src/lib/gifFrames'
import { encodeGif } from '../../src/lib/gif'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

async function png() {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(40, 24)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f4f4f4'
  ctx.fillRect(0, 0, 40, 24)
  ctx.fillStyle = '#102426'
  ctx.fillRect(4, 4, 12, 12)
  return new File([canvas.toBuffer('image/png')], 'sample.png', { type: 'image/png' })
}

describe('rewritten tools', () => {
  it('runs image, pdf, audio, file, and design tools and checks their output', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const image = await png()
    const downloads: [string, string][] = [
      ['add-caption', 'Add text'],
      ['add-text-to-image', 'Add text'],
      ['image-redact', 'Redact'],
      ['image-optimizer', 'Optimize'],
      ['image-transform', 'Rotate 90°'],
      ['image-to-ico', 'Export ICO'],
      ['app-icon-generator', 'Export icons'],
      ['remove-metadata', 'Remove metadata'],
      ['social-image-maker', 'Resize'],
      ['instagram-story-image', 'Resize'],
      ['signature-extractor', 'Extract signature'],
      ['code-to-image', 'Export PNG'],
      ['text-favicon', 'Export favicon'],
    ]
    for (const [slug, button] of downloads) {
      const view = renderTool(slug)
      const input = view.container.querySelector('input[type=file]')
      if (input) await user.upload(input as HTMLInputElement, new File([await image.arrayBuffer()], 'sample.png', { type: 'image/png' }))
      expect(within(view.container).queryByRole('button', { name: button }), slug).toBeTruthy()
      await user.click(within(view.container).getByRole('button', { name: button }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }

    const palette = renderTool('image-palette')
    await user.upload(palette.container.querySelector('input[type=file]') as HTMLInputElement, image)
    await user.click(within(palette.container).getByRole('button', { name: 'Extract palette' }))
    await waitFor(() => expect(palette.container.querySelector('.out')!.textContent).toMatch(/#/))
    palette.unmount()

    const meta = renderTool('image-metadata')
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'sample.png', { type: 'image/png' }))
    await user.click(within(meta.container).getByRole('button', { name: 'Inspect' }))
    expect(await meta.findByText(/40 × 24/)).toBeInTheDocument()
    meta.unmount()

    const viewer = renderTool('image-viewer')
    await user.upload(viewer.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'sample.png', { type: 'image/png' }))
    expect(await viewer.findByAltText('Viewer')).toBeInTheDocument()
    viewer.unmount()

    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const page = doc.addPage([400, 300])
    page.drawText('CONFIDENTIAL report', { x: 24, y: 240, size: 14, font })
    const pdf = new File([await doc.save()], 'one.pdf', { type: 'application/pdf' })
    for (const slug of ['pdf-page-dimensions', 'pdf-size-analyzer', 'pdf-version', 'pdf-fonts', 'pdf-attachments', 'pdf-color-space', 'pdf-structure', 'pdf-studio']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.arrayBuffer()], 'one.pdf', { type: 'application/pdf' }))
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      await waitFor(() => expect(view.container.querySelector('.out')!.textContent!.length).toBeGreaterThan(4))
      view.unmount()
    }
    for (const slug of ['pdf-flatten', 'pdf-redact', 'pdf-crop', 'pdf-n-up', 'pdf-booklet', 'pdf-sign', 'pdf-annotate', 'pdf-editor', 'pdf-images', 'pdf-screenshot', 'pdf-presentation', 'pdf-to-excel']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.arrayBuffer()], 'one.pdf', { type: 'application/pdf' }))
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 8000 })
      click.mockClear()
      view.unmount()
    }
    const compare = renderTool('pdf-compare')
    const inputs = compare.container.querySelectorAll('input[type=file]')
    await user.upload(inputs[0] as HTMLInputElement, new File([await pdf.arrayBuffer()], 'one.pdf', { type: 'application/pdf' }))
    await user.upload(inputs[1] as HTMLInputElement, new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))
    await user.click(within(compare.container).getByRole('button', { name: 'Run' }))
    expect(await compare.findByText(/Right pages: 1/)).toBeInTheDocument()
    compare.unmount()
    const interleave = renderTool('pdf-interleave')
    const pdfInputs = interleave.container.querySelectorAll('input[type=file]')
    await user.upload(pdfInputs[0] as HTMLInputElement, new File([await pdf.arrayBuffer()], 'one.pdf', { type: 'application/pdf' }))
    await user.upload(pdfInputs[1] as HTMLInputElement, new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))
    await user.click(within(interleave.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    interleave.unmount()

    for (const slug of ['audio-joiner', 'extract-audio', 'audio-converter', 'normalize-audio', 'stereo-to-mono', 'audio-pitch', 'audio-fade']) {
      const view = renderTool(slug)
      const fileInputs = view.container.querySelectorAll('input[type=file]')
      await user.upload(fileInputs[0] as HTMLInputElement, new File(['wav'], 'a.wav', { type: 'audio/wav' }))
      if (fileInputs[1]) await user.upload(fileInputs[1] as HTMLInputElement, new File(['wav'], 'b.wav', { type: 'audio/wav' }))
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      await waitFor(() => expect(view.container.textContent).toMatch(/ch/))
      view.unmount()
    }

    for (const slug of ['background-generator', 'mesh-gradient-generator', 'pattern-generator', 'css-pattern-generator', 'noise-texture-generator', 'css-blob-generator', 'css-noise-generator', 'css-playground', 'font-pairing', 'neo-brutalism-generator']) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('input')!, { target: { value: '#123456' } })
      expect(view.container.querySelector('.out')!.textContent!.length).toBeGreaterThan(8)
      await user.click(within(view.container).getByRole('button', { name: 'Download PNG' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }
    const svg = renderTool('svg-inspector')
    fireEvent.change(svg.container.querySelector('textarea')!, { target: { value: '<svg width="10" height="8"><circle /></svg>' } })
    expect(svg.container.textContent).toContain('width 10')
    svg.unmount()

    const compareFiles = renderTool('file-compare')
    await user.upload(compareFiles.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['abc'], 'a.txt'), new File(['abd'], 'b.txt')])
    await user.click(within(compareFiles.container).getByRole('button', { name: 'Compare' }))
    expect(await compareFiles.findByText(/Different at byte 2/)).toBeInTheDocument()
    compareFiles.unmount()

    const types = renderTool('file-type-detector')
    await user.upload(types.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['{"a":1}'], 'a.json', { type: 'application/json' })])
    await user.click(within(types.container).getByRole('button', { name: 'Detect' }))
    expect(await types.findByText(/json/)).toBeInTheDocument()
    types.unmount()

    const md = renderTool('markdown-editor')
    await user.click(within(md.container).getByRole('button', { name: 'Preview' }))
    await waitFor(() => expect(md.container.querySelector('.out')!.innerHTML).toMatch(/<h1>|<strong>/))
    md.unmount()

    const video = renderTool('video-compress')
    await user.upload(video.container.querySelector('input[type=file]') as HTMLInputElement, new File(['vid'], 'clip.mp4', { type: 'video/mp4' }))
    await user.click(within(video.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 5000 })
    video.unmount()

    const gif = await encodeGif([{ data: new Uint8ClampedArray(16).fill(80), width: 2, height: 2 } as ImageData])
    const frames = await extractGifFrames(gif)
    expect(frames.length).toBeGreaterThan(0)

    const img = await (await import('../../src/lib/image')).loadImage(image)
    expect(applyNamedEffect(img, 'halftone', 4).width).toBe(40)
    expect(applyNamedEffect(img, 'pixelart', 4).width).toBe(40)
    expect(applyNamedEffect(img, 'sketch', 4).width).toBe(40)
    expect(applyNamedEffect(img, 'removebg', 4).width).toBe(40)
    expect(extractPalette(new Uint8ClampedArray([10, 20, 30, 255])).length).toBe(1)
    expect(readJpegExif(Uint8Array.from([0, 1, 2]))).toMatch(/not a JPEG/)
    expect((await stripImageMetadata(image)).type).toBe('image/png')
    expect((await fitImage(image, 16, 16)).width).toBe(16)
    expect((await renderTextImage('hi', 32, 32)).width).toBe(32)

    const flat = await flattenPdf(pdf)
    expect(flat.type).toBe('application/pdf')
    expect((await redactPdf(pdf, 'CONFIDENTIAL')).type).toBe('application/pdf')
    expect((await unlockPdf(pdf, '')).note).toMatch(/not encrypted/)
    expect(await inspectPdf(pdf, 'size')).toMatch(/File bytes/)
    expect(await inspectPdf(pdf, 'color')).toMatch(/Color space|No color/)

    const ctx = new OfflineAudioContext(2, 64, 8000)
    const buf = ctx.createBuffer(2, 64, 8000)
    buf.getChannelData(0).fill(0.4)
    buf.getChannelData(1).fill(0.2)
    expect(concatAudio([buf, buf]).length).toBe(128)
    expect(fadeAudio(buf).length).toBe(64)
    expect(processAudio(buf, 'fade').length).toBe(64)
    expect(processAudio(buf, 'inspect').numberOfChannels).toBe(2)
    expect(spectrogramCanvas(buf).width).toBe(320)

    const media = document.createElement('video')
    Object.defineProperty(media, 'duration', { value: 0.2 })
    Object.defineProperty(media, 'videoWidth', { value: 16 })
    Object.defineProperty(media, 'videoHeight', { value: 12 })
    await seekVideo(media, 0)
    expect((await captureVideoFrames(media, 2)).length).toBe(2)
    click.mockRestore()
  }, 60_000)
})
