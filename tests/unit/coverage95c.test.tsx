import { fireEvent, render, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { DropZone } from '../../src/components/DropZone'
import { Layout } from '../../src/components/Layout'
import { HomePage } from '../../src/pages/Home'
import { rgbToHsl } from '../../src/lib/color'
import { csvToObjects } from '../../src/lib/csv'
import { detectFile } from '../../src/lib/detect'
import { encodeGif } from '../../src/lib/gif'
import { md5 } from '../../src/lib/hash'
import { canvasToBlob, extForFormat, mimeForFormat } from '../../src/lib/image'
import { buildUtm, extractEmails, extractHashtags, jsonToSql, jsonToTypescript, splitThread } from '../../src/lib/logic'
import { resolvePdfWorker } from '../../src/lib/pdf'
import { pushRecent, stageFile } from '../../src/lib/storage'
import { encryptBytes } from '../../src/lib/crypto'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { Route, Routes } from 'react-router-dom'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('alternate branches', () => {
  it('covers library fallbacks and both sides of data branches', async () => {
    expect(rgbToHsl(255, 0, 10).h).toBeGreaterThan(300)
    expect(rgbToHsl(10, 255, 0).h).toBeGreaterThan(80)
    expect(csvToObjects('a,b\n1')[0].b).toBe('')
    expect((await detectFile(new File(['hello world'], 'note.txt', { type: 'text/plain' }))).kind).toBe('text')
    expect((await detectFile(new File([Uint8Array.from([0, 1, 2, 3])], 'blob.bin', { type: '' }))).kind).toBe('unknown')
    expect(md5(new Uint8Array(56)).length).toBe(32)
    expect(mimeForFormat('webp')).toBe('image/webp')
    expect(extForFormat('webp')).toBe('webp')
    expect(jsonToTypescript('[[{"id":1}]]')).toContain('id')
    expect(jsonToTypescript('["a"]')).toContain('string')
    expect(extractEmails('none')).toBe('')
    expect(extractHashtags('none')).toBe('')
    expect(buildUtm('https://example.com', '', '', '')).toBe('https://example.com/')
    expect(jsonToSql('[{"name":null}]')).toContain('NULL')
    expect(splitThread('')).toBe('')
    expect(splitThread('one two three', 12)).toContain('1/')
    const blank = document.createElement('canvas')
    blank.width = 2
    blank.height = 2
    expect(encodeGif([blank.getContext('2d')!.getImageData(0, 0, 2, 2)]).size).toBeGreaterThan(20)
    const previous = (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    delete (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    expect(resolvePdfWorker('https://example.com/pdf.worker.mjs')).toContain('https://')
    expect(resolvePdfWorker('/pdf.worker.mjs')).toBeTruthy()
    ;(globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER = previous
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const original = canvas.toBlob.bind(canvas)
    canvas.toBlob = (cb) => cb(null)
    await expect(canvasToBlob(canvas)).rejects.toThrow(/Export failed/)
    canvas.toBlob = original
  })

  it('ignores actions until a file is chosen and rejects staged files the tool does not accept', async () => {
    const user = (await import('@testing-library/user-event')).default.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    for (const [slug, button] of [
      ['image-resize', 'Resize'],
      ['image-crop', 'Crop'],
      ['image-watermark', 'Export'],
      ['favicon-generator', 'Export ZIP'],
      ['image-to-ascii', 'Convert'],
      ['file-hash', 'Hash'],
      ['file-inspector', 'Inspect'],
      ['encrypt-file', 'Encrypt'],
      ['dxf-viewer', 'Render'],
      ['zip-extract', 'Download files'],
      ['pdf-delete-pages', 'Apply'],
      ['pdf-to-images', 'Export images'],
      ['pdf-viewer', 'Preview'],
      ['threshold-image', 'Export'],
      ['bmp-to-png', 'Convert'],
      ['phone-mockup', 'Frame'],
      ['pdf-page-counter', 'Run'],
      ['audio-speed', 'Process'],
      ['docx-to-pdf', 'Convert text to PDF'],
      ['pptx-to-pdf', 'Convert slide text to PDF'],
      ['pdf-unlock', 'Unlock'],
      ['font-inspector', 'Inspect'],
    ] as const) {
      const view = renderTool(slug)
      await user.click(within(view.container).getByRole('button', { name: button }))
      expect(click).not.toHaveBeenCalled()
      view.unmount()
    }
    click.mockRestore()

    await stageFile({ name: 'note.txt', type: 'text/plain', size: 4, blob: new Blob(['note']), detected: 'text' })
    window.history.replaceState({}, '', '/tools/image-resize?handoff=1')
    const rejected = renderTool('image-resize')
    await waitFor(() => expect(rejected.container.textContent).not.toContain('note.txt'))
    rejected.unmount()
    window.history.replaceState({}, '', '/')

    window.history.replaceState({}, '', '/tools/pdf-merge?handoff=1')
    const empty = renderTool('pdf-merge')
    await waitFor(() => expect(empty.container.textContent).not.toContain('note.txt'))
    empty.unmount()
    window.history.replaceState({}, '', '/')
  })

  it('runs remaining image, pdf, audio, and text branches', async () => {
    const user = (await import('@testing-library/user-event')).default.setup()
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(10, 6)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 5, 6)
    ctx.fillStyle = '#2040c0'
    ctx.fillRect(5, 0, 5, 6)
    const image = new File([canvas.toBuffer('image/png')], 'mix.png', { type: 'image/png' })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    for (const slug of ['color-blindness-simulator', 'image-border', 'duotone-generator', 'pixel-art-maker', 'photo-to-sketch']) {
      if (!TOOL_COMPONENTS[slug]) continue
      const view = renderTool(slug)
      const amount = view.container.querySelector('input[type=number]')
      if (amount) fireEvent.change(amount, { target: { value: '2' } })
      expect(view.container.querySelector('input[type=file]'), slug).toBeTruthy()
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'mix.png', { type: 'image/png' }))
      expect(within(view.container).queryByRole('button', { name: 'Export' }), `${slug} ${view.container.textContent}`).toBeTruthy()
      await user.click(within(view.container).getByRole('button', { name: 'Export' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }

    const threshold = renderTool('threshold-image')
    fireEvent.change(threshold.container.querySelector('input[type=number]')!, { target: { value: '20' } })
    await user.upload(threshold.container.querySelector('input[type=file]') as HTMLInputElement, image)
    await user.click(within(threshold.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    threshold.unmount()

    const white = renderTool('remove-white-background')
    await user.upload(white.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'mix.png', { type: 'image/png' }))
    await waitFor(() => expect(white.container.querySelector('img[alt="Result"]')).toBeTruthy())
    white.unmount()

    const named = renderTool('bmp-to-png')
    await user.upload(named.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'photo.bmp', { type: '' }))
    await user.click(within(named.container).getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(0))
    named.unmount()

    const frame = renderTool('browser-mockup')
    if (TOOL_COMPONENTS['browser-mockup']) {
      await user.upload(frame.container.querySelector('input[type=file]') as HTMLInputElement, new File([await image.arrayBuffer()], 'mix.png', { type: 'image/png' }))
      await user.click(within(frame.container).getByRole('button', { name: 'Frame' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
    }
    frame.unmount()

    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    doc.addPage([80, 60])
    const pdfBytes = await doc.save()
    for (const slug of ['pdf-to-webp', 'pdf-to-excel', 'pdf-images']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([pdfBytes], 'one.pdf', { type: 'application/pdf' }))
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 8000 })
      click.mockClear()
      view.unmount()
    }

    const audio = renderTool('audio-joiner')
    await user.upload(audio.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(audio.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(audio.container.textContent).toMatch(/Hz/))
    audio.unmount()

    const silent = renderTool('normalize-audio')
    await user.upload(silent.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(silent.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    silent.unmount()

    const samples: [string, string][] = [
      ['extract-mentions', 'no mentions'],
      ['extract-numbers', 'none'],
      ['extract-phone-numbers', 'none'],
      ['text-analyzer', '   '],
      ['hashtag-formatter', 'none'],
      ['regex-match-extractor', '!!!'],
      ['json-schema', '[1]'],
      ['xml-validator', '<a>'],
      ['curl-converter', 'no url here'],
      ['fetch-generator', '   '],
      ['axios-generator', ''],
      ['httpie-generator', ''],
      ['csv-analyzer', ''],
      ['ipv6-calculator', '2001:db8::1'],
      ['ipv6-calculator', '2001:db8:0:0:0:0:0:1'],
      ['ip-range-to-cidr', '10.0.0.1'],
      ['random-picker', ''],
    ]
    for (const [slug, sample] of samples) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: sample } })
      const run = within(view.container).queryByRole('button', { name: 'Run' })
      if (run) await user.click(run)
      await waitFor(() => expect((view.container.querySelector('.out')?.textContent || view.container.querySelector('.error')?.textContent || '').length).toBeGreaterThan(0))
      view.unmount()
    }

    const cipher = await encryptBytes(new TextEncoder().encode('secret text'), 'pw')
    const dec = renderTool('decrypt-file')
    await user.upload(dec.container.querySelector('input[type=file]') as HTMLInputElement, new File([cipher], 'note.bkenc'))
    fireEvent.change(dec.container.querySelector('input[type=password]')!, { target: { value: 'pw' } })
    await user.click(within(dec.container).getByRole('button', { name: 'Decrypt' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    dec.unmount()

    const screen = renderTool('screen-recorder')
    await user.click(within(screen.container).getByRole('button', { name: 'Start' }))
    await user.click(within(screen.container).getByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('link', { name: 'Download' })).toBeInTheDocument()
    screen.unmount()

    const units = renderTool('unit-converter')
    fireEvent.change(units.container.querySelector('select')!, { target: { value: 'weight' } })
    fireEvent.change(units.container.querySelector('select')!, { target: { value: 'length' } })
    expect(units.container.textContent).toMatch(/3\.28/)
    units.unmount()

    const chmod = renderTool('chmod-calculator')
    const boxes = chmod.container.querySelectorAll('input[type=checkbox]')
    await user.click(boxes[0])
    await user.click(boxes[4])
    expect(chmod.container.textContent).toMatch(/\d{3}/)
    chmod.unmount()

    const mime = renderTool('mime-lookup')
    fireEvent.change(mime.container.querySelector('textarea')!, { target: { value: 'png' } })
    await waitFor(() => expect(mime.container.textContent).toContain('image/png'))
    mime.unmount()

    const replace = renderTool('find-replace')
    const areas = replace.container.querySelectorAll('textarea')
    fireEvent.change(areas[0], { target: { value: 'Bellykit' } })
    fireEvent.change(areas[1], { target: { value: 'no separator' } })
    await user.click(within(replace.container).getByRole('button', { name: 'Compare' }))
    expect(await replace.findByText(/find => replace/)).toBeInTheDocument()
    fireEvent.change(areas[1], { target: { value: ' => x' } })
    await user.click(within(replace.container).getByRole('button', { name: 'Compare' }))
    expect(await replace.findByText(/Enter the text to find/)).toBeInTheDocument()
    replace.unmount()

    const dxf = renderTool('dxf-viewer')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLINE\n10\n1\n20\n1\n11\n1\n21\n1\n0\nLWPOLYLINE\n10\n1\n20\n1\n10\n2\n20\n2'], 'flat.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/entities/)).toBeInTheDocument()
    dxf.unmount()

    const meta = renderTool('file-size-analyzer')
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['x'], 'raw.bin', { type: '' })])
    expect(await meta.findByText(/Total bytes: 1/)).toBeInTheDocument()
    meta.unmount()
    click.mockRestore()
  }, 60_000)

  it('covers drop zone and recent fallbacks', async () => {
    render(
      <MemoryRouter>
        <DropZone />
      </MemoryRouter>,
    )
    const zone = document.querySelector('.drop')!
    fireEvent.drop(zone, { dataTransfer: { files: [] } })
    const paste = new Event('paste') as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { items: [{ kind: 'string', getAsFile: () => null }] } })
    window.dispatchEvent(paste)
    const input = document.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [] } })
    expect(zone.textContent).toContain('Drop a file here')

    pushRecent('missing-recent-tool')
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect(document.body.textContent).toContain('missing-recent-tool')
  })
})
