import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { inspectPdf, interleavePdfs, stampPdfMode } from '../../src/lib/pdfTools'
import { captureVideoFrames, recordProcessedVideo, seekVideo, videoToGif } from '../../src/lib/videoTools'

function renderTool(slug: string) {
  return render(TOOL_COMPONENTS[slug]({}))
}

async function pdf(label: string, pages = 1) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont('Helvetica')
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([220, 140])
    page.drawText(`${label}${i}`, { x: 12, y: 80, size: 12, font })
  }
  return new Blob([await doc.save()], { type: 'application/pdf' })
}

describe('extra rewritten branches', () => {
  it('covers alternate inputs for text, pdf, and video helpers', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    for (const [slug, sample, pattern] of [
      ['relative-time', new Date().toISOString(), /just now|seconds|minutes/],
      ['relative-time', String(Math.floor(Date.now() / 1000) + 120), /in /],
      ['relative-time', 'not-a-date', /Invalid/],
      ['ip-range-to-cidr', '10.0.0.2-10.0.0.1', /before/],
      ['ip-range-to-cidr', '10.0.0.1', /10\.0\.0\.1\/32/],
      ['json-unflatten', '{"a.b":1,"d[1]":"z"}', /"b": 1/],
      ['curl-converter', 'curl https://example.test', /GET/],
      ['octal-converter', 'AB', /101 102/],
      ['hashtag-formatter', '#Belly #belly', /#belly/],
    ] as const) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: sample } })
      await waitFor(() => expect(`${view.container.querySelector('.out')?.textContent || ''} ${view.container.querySelector('.error')?.textContent || ''}`).toMatch(pattern))
      view.unmount()
    }

    const border = renderTool('image-border')
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(8, 8)
    canvas.getContext('2d').fillRect(0, 0, 8, 8)
    await user.upload(border.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    fireEvent.change(border.container.querySelector('input[type=number]')!, { target: { value: '4' } })
    await user.click(within(border.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    border.unmount()

    const left = await pdf('A', 2)
    const right = await pdf('B', 1)
    expect(await inspectPdf(left, 'compare', right)).toMatch(/text differs|same text/)
    expect(await inspectPdf(left, 'unknown')).toMatch(/Pages: 2/)
    const mixed = await PDFDocument.load(await (await interleavePdfs(left, right)).arrayBuffer())
    expect(mixed.getPageCount()).toBe(3)
    expect((await stampPdfMode(left, 'sign', '')).type).toBe('application/pdf')
    expect((await stampPdfMode(left, 'annotate', '')).type).toBe('application/pdf')
    expect((await stampPdfMode(left, 'editor', '')).type).toBe('application/pdf')

    const interleave = renderTool('pdf-interleave')
    await user.upload(interleave.container.querySelector('input[type=file]') as HTMLInputElement, new File([await left.arrayBuffer()], 'a.pdf', { type: 'application/pdf' }))
    await user.click(within(interleave.container).getByRole('button', { name: 'Run' }))
    expect(await interleave.findByText(/second PDF/)).toBeInTheDocument()
    interleave.unmount()

    for (const slug of ['mute-video', 'video-speed', 'video-trim', 'video-to-gif', 'gif-maker-media', 'video-thumbnails', 'video-rotate', 'video-crop']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File(['vid'], 'clip.mp4', { type: 'video/mp4' }))
      await user.click(within(view.container).getByRole('button', { name: 'Export' }))
      await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 5000 })
      click.mockClear()
      view.unmount()
    }

    const media = document.createElement('video')
    media.currentTime = 0.4
    await seekVideo(media, 0.1)
    Object.defineProperty(media, 'videoWidth', { value: 0 })
    Object.defineProperty(media, 'videoHeight', { value: 0 })
    Object.defineProperty(media, 'duration', { value: NaN })
    expect((await captureVideoFrames(media, 1))[0].width).toBe(160)
    expect((await videoToGif(media)).type).toBe('image/gif')
    const original = HTMLCanvasElement.prototype.captureStream
    // @ts-expect-error test fallback
    HTMLCanvasElement.prototype.captureStream = undefined
    const fallback = await recordProcessedVideo(media, 'compress')
    expect(fallback.name).toMatch(/png|webm/)
    HTMLCanvasElement.prototype.captureStream = original
    click.mockRestore()
  }, 40_000)
})
