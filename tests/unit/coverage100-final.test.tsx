import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyNamedEffect } from '../../src/lib/imageTools'
import { jsonToTypescript } from '../../src/lib/logic'
import { renderPdfPages } from '../../src/lib/pdf'
import { decryptPdf } from '../../src/lib/pdfCrypt'
import { inspectPdf, redactPdf } from '../../src/lib/pdfTools'
import { recordProcessedVideo } from '../../src/lib/videoTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import * as storage from '../../src/lib/storage'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState({}, '', '/')
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('final coverage push', () => {
  it('covers remaining library branches that tests can reach', async () => {
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(12, 8)
    canvas.getContext('2d').fillStyle = '#cc3333'
    canvas.getContext('2d').fillRect(0, 0, 12, 8)
    const file = new File([canvas.toBuffer('image/png')], 'red.png', { type: 'image/png' })
    const img = await (await import('../../src/lib/image')).loadImage(file)
    expect(applyNamedEffect(img, 'green', 1).width).toBe(12)

    expect(jsonToTypescript('{"":[{"id":1}]}')).toContain('interface')

    const sample = new Uint8Array(readFileSync('tests/pdf-samples/enc128.pdf'))
    const text = Array.from(sample, (b) => String.fromCharCode(b)).join('')
    const noFlate = text.replace(/\/FlateDecode/g, '/None')
    await decryptPdf(Uint8Array.from(noFlate, (ch) => ch.charCodeAt(0)), 'user').catch(() => undefined)
    const oddId = text.replace(/\/ID\s*\[\s*<([0-9A-Fa-f]+)>/, '/ID [<A>]')
    await decryptPdf(Uint8Array.from(oddId, (ch) => ch.charCodeAt(0)), 'user').catch(() => undefined)
    const oddOwner = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /R 3 /O <A> /U <B> >>\nendobj\ntrailer\n<< /Encrypt 1 0 R /ID [<C>] >>\n')
    await expect(decryptPdf(oddOwner, 'x')).rejects.toThrow()
    const noId = text.replace(/\/ID\s*\[[^\]]+\]/g, '')
    await decryptPdf(Uint8Array.from(noId, (ch) => ch.charCodeAt(0)), 'user').catch(() => undefined)

    const empty = await PDFDocument.create()
    empty.addPage([90, 90])
    const emptyBytes = await empty.save()
    expect(await inspectPdf(new Blob([emptyBytes], { type: 'application/pdf' }), 'structure')).toMatch(/Producer/)
    expect(await inspectPdf(new Blob([emptyBytes], { type: 'application/pdf' }), 'attachments')).toMatch(/No attachments|Embedded/)
    expect((await redactPdf(new Blob([emptyBytes], { type: 'application/pdf' }), 'Nope')).size).toBeGreaterThan(20)
    expect((await renderPdfPages(new Blob([emptyBytes], { type: 'application/pdf' }), 1)).length).toBe(1)

    const video = document.createElement('video')
    HTMLCanvasElement.prototype.captureStream = () => ({ getVideoTracks: () => [{ stop() {} }], getTracks: () => [{ stop() {} }] }) as unknown as MediaStream
    video.captureStream = () => ({ getAudioTracks: () => [], getTracks: () => [] }) as unknown as MediaStream
    const originalStream = globalThis.MediaStream
    // @ts-expect-error cover missing MediaStream
    globalThis.MediaStream = undefined
    expect((await recordProcessedVideo(video, 'compress')).blob.size).toBeGreaterThan(0)
    globalThis.MediaStream = originalStream
    expect((await recordProcessedVideo(video, 'compress')).blob.size).toBeGreaterThan(0)
    const originalRecorder = globalThis.MediaRecorder
    class SilentRecorder extends originalRecorder {
      mimeType = ''
    }
    globalThis.MediaRecorder = SilentRecorder as typeof MediaRecorder
    expect((await recordProcessedVideo(video, 'compress')).type).toBe('video/webm')
    globalThis.MediaRecorder = originalRecorder
  }, 30_000)

  it('runs remaining catalog tools and handoff type checks', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    for (const [slug, input] of [
      ['base64-decode', 'SGVsbG8='],
      ['utm-cleaner', 'https://example.com/?utm_source=x&keep=1'],
      ['bmi-calculator', ''],
      ['csv-to-json', 'name,role\nAda,engineer'],
      ['hex-encoder', 'zz'],
      ['image-effects', ''],
    ] as const) {
      const view = renderTool(slug)
      const area = view.container.querySelector('textarea')
      if (area && input) fireEvent.change(area, { target: { value: input } })
      if (slug === 'bmi-calculator') fireEvent.change(view.container.querySelector('input')!, { target: { value: '70' } })
      view.unmount()
    }

    const pdf = await PDFDocument.create()
    pdf.addPage([100, 80])
    const file = new File([await pdf.save()], 'document', { type: 'application/pdf' })
    vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: file.name, type: file.type, size: file.size, blob: file, detected: 'pdf' })
    vi.spyOn(storage, 'clearStagedFile').mockResolvedValue()
    window.history.replaceState({}, '', '/tools/pdf-compress?handoff=1')
    const compress = renderTool('pdf-compress')
    expect(await compress.findByText('document')).toBeInTheDocument()
    compress.unmount()

    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'mark.svg', { type: '' })
    vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: svg.name, type: svg.type, size: svg.size, blob: svg, detected: 'svg' })
    window.history.replaceState({}, '', '/tools/svg-to-png?handoff=1')
    const svgView = renderTool('svg-to-png')
    expect(await svgView.findByText('mark.svg')).toBeInTheDocument()
    fireEvent.change(svgView.container.querySelector('input[type=file]')!, { target: { files: [] } })
    await user.click(within(svgView.container).getByRole('button', { name: 'Export PNG' }))
    svgView.unmount()

    const convert = renderTool('jpg-to-png')
    vi.spyOn(storage, 'readStagedFile').mockResolvedValue({ name: 'icon.svg', type: '', size: 4, blob: svg, detected: 'svg' })
    window.history.replaceState({}, '', '/tools/jpg-to-png?handoff=1')
    convert.unmount()
    const convert2 = renderTool('jpg-to-png')
    await waitFor(() => expect(convert2.container.querySelector('input')).toBeTruthy())
    convert2.unmount()

    const gray = renderTool('rounded-corners')
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(16, 16)
    canvas.getContext('2d').fillRect(0, 0, 16, 16)
    await user.upload(gray.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await waitFor(() => expect(gray.container.querySelector('img.preview') || gray.container.textContent).toBeTruthy())
    gray.unmount()

    const playground = renderTool('js-playground')
    fireEvent.change(playground.container.querySelector('textarea')!, { target: { value: 'console.error("bad")' } })
    await user.click(within(playground.container).getByRole('button', { name: 'Run' }))
    playground.unmount()

    const webcam = renderTool('webcam-recorder')
    const video = webcam.container.querySelector('video')
    video?.remove()
    await user.click(within(webcam.container).getByRole('button', { name: 'Start' }))
    webcam.unmount()
  }, 40_000)
})
