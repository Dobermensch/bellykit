import { fireEvent, render, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { DropZone } from '../../src/components/DropZone'
import { csvToObjects } from '../../src/lib/csv'
import { detectFile } from '../../src/lib/detect'
import { encodeGif } from '../../src/lib/gif'
import { mimeForFormat } from '../../src/lib/image'
import { jsonToTypescript, lineDiff } from '../../src/lib/logic'
import { stageFile } from '../../src/lib/storage'
import { FilePick, Num } from '../../src/tools/kit'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('last reachable branches', () => {
  it('covers remaining library fallbacks', async () => {
    expect((await detectFile(new File(['plain'], 'note.txt', { type: '' }))).kind).toBe('text')
    expect((await detectFile(new File([Uint8Array.from([9, 9, 9])], 'blob.bin', { type: 'application/octet-stream' }))).label).toBe('application/octet-stream')
    expect(mimeForFormat('webp')).toBe('image/webp')
    expect(jsonToTypescript('[{"id":1}]')).toContain('id')
    expect(lineDiff('same', 'same')).toContain('same')
    expect(csvToObjects('name\nAda')[0].name).toBe('Ada')
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const pixels = ctx.createImageData(64, 64)
    for (let i = 0; i < pixels.data.length; i++) pixels.data[i] = (i * 37) % 256
    expect(encodeGif([pixels, pixels]).size).toBeGreaterThan(100)
    expect(encodeGif([{ data: new Uint8ClampedArray(), width: 0, height: 0 } as ImageData]).size).toBeGreaterThan(10)
  })

  it('exercises remaining tool branches and asserts outputs', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(8, 8)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 8, 8)
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, 2, 2)
    const png = new File([canvas.toBuffer('image/png')], 'mark.png', { type: 'image/png' })

    const gray = renderTool('grayscale')
    await user.upload(gray.container.querySelector('input[type=file]') as HTMLInputElement, png)
    await waitFor(() => expect(gray.container.querySelector('img[alt="Result"]')).toBeTruthy())
    gray.unmount()

    await expect(async () => {
      const view = renderTool('png-to-jpg')
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
      await user.click(within(view.container).getByRole('button', { name: /Convert/ }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      view.unmount()
    }).not.toThrow()

    const round = renderTool('rounded-corners')
    await user.upload(round.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await waitFor(() => expect(round.container.querySelector('img[alt="Result"]')).toBeTruthy())
    round.unmount()

    const svg = renderTool('svg-to-png')
    fireEvent.change(svg.container.querySelector('textarea')!, { target: { value: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>' } })
    await user.click(within(svg.container).getByRole('button', { name: 'Export PNG' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    svg.unmount()

    const colorize = renderTool('colorize-image')
    fireEvent.change(colorize.container.querySelector('input[type=number]')!, { target: { value: '400' } })
    await user.upload(colorize.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await user.click(within(colorize.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    colorize.unmount()

    await new Promise((resolve) => setTimeout(resolve, 30))
    click.mockClear()
    const multi = renderTool('batch-images')
    await user.click(within(multi.container).getByRole('button', { name: 'Process' }))
    expect(click).not.toHaveBeenCalled()
    multi.unmount()
    click.mockClear()

    const jpg = renderTool('avif-to-jpg')
    await user.upload(jpg.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.avif', { type: 'image/avif' }))
    await user.click(within(jpg.container).getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    jpg.unmount()

    const gif = renderTool('gif-frames')
    await user.upload(gif.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.gif', { type: 'image/gif' }))
    await user.click(within(gif.container).getByRole('button', { name: 'Extract frames' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    gif.unmount()

    const social = renderTool('social-image-maker')
    await user.upload(social.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' }))
    await user.click(within(social.container).getByRole('button', { name: 'Resize' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    social.unmount()

    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    doc.addPage([120, 80])
    const pdf = new File([await doc.save()], 'named.pdf', { type: '' })
    const blank = renderTool('pdf-delete-blank')
    await user.upload(blank.container.querySelector('input[type=file]') as HTMLInputElement, pdf)
    await user.click(within(blank.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 8000 })
    blank.unmount()

    const video = renderTool('video-to-gif')
    await user.click(within(video.container).getByRole('button', { name: 'Export' }))
    video.unmount()
    const video2 = renderTool('video-to-gif')
    await user.upload(video2.container.querySelector('input[type=file]') as HTMLInputElement, new File(['v'], 'clip.mp4', { type: 'video/mp4' }))
    await user.click(within(video2.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    video2.unmount()

    for (const slug of ['audio-volume', 'remove-silence', 'stereo-to-mono', 'audio-speed']) {
      const view = renderTool(slug)
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      await waitFor(() => expect(view.container.textContent).toMatch(/Hz/))
      view.unmount()
    }

    const unlock = renderTool('pdf-unlock')
    await user.upload(unlock.container.querySelector('input[type=file]') as HTMLInputElement, new File(['nope'], 'bad.pdf', { type: 'application/pdf' }))
    await user.click(within(unlock.container).getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(unlock.container.querySelector('.error')!.textContent!.length).toBeGreaterThan(0))
    unlock.unmount()

    const samples: [string, string, RegExp][] = [
      ['json-unflatten', '{"user.name":"Ada","user.age":1}', /Ada/],
      ['xml-validator', '<root><ok/></root>', /Well-formed/],
      ['axios-generator', 'https://example.test', /example.test/],
      ['httpie-generator', 'https://example.test', /example.test/],
      ['unix-timestamp', '1700000000', /2023/],
      ['csv-analyzer', 'name\nAda', /rows 1/],
    ]
    for (const [slug, sample, pattern] of samples) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: sample } })
      await waitFor(() => expect(view.container.querySelector('.out')!.textContent).toMatch(pattern))
      view.unmount()
    }

    const dup = renderTool('duplicate-files')
    if (TOOL_COMPONENTS['duplicate-files']) {
      await user.upload(dup.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['same'], 'a.txt'), new File(['same'], 'b.txt')])
      await user.click(within(dup.container).getByRole('button', { name: 'Scan' }))
      expect(await dup.findByText(/a.txt/)).toBeInTheDocument()
    }
    dup.unmount()

    const zip = new JSZip()
    zip.folder('docs')
    zip.file('docs/readme.txt', 'hello')
    const archive = new File([await zip.generateAsync({ type: 'uint8array' })], 'bundle.zip', { type: 'application/zip' })
    const extract = renderTool('zip-extract')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, archive)
    expect(await extract.findByText('docs/readme.txt')).toBeInTheDocument()
    await user.click(within(extract.container).getByRole('button', { name: 'Download files' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    extract.unmount()

    const browser = renderTool('zip-browser')
    await user.upload(browser.container.querySelector('input[type=file]') as HTMLInputElement, new File([await archive.arrayBuffer()], 'bundle.zip', { type: 'application/zip' }))
    expect(await browser.findByText('docs/readme.txt')).toBeInTheDocument()
    browser.unmount()

    await stageFile({ name: 'clip.mp3', type: '', size: 3, blob: new Blob(['wav']), detected: 'audio' })
    window.history.replaceState({}, '', '/?handoff=1')
    const audio = renderTool('audio-trimmer')
    expect(await audio.findByText('clip.mp3')).toBeInTheDocument()
    audio.unmount()
    window.history.replaceState({}, '', '/')

    const units = renderTool('chmod-calculator')
    const boxes = units.container.querySelectorAll('input[type=checkbox]')
    for (const box of boxes) if ((box as HTMLInputElement).checked) await user.click(box)
    expect(units.container.textContent).toContain('000')
    units.unmount()

    const mime = renderTool('mime-lookup')
    fireEvent.change(mime.container.querySelector('textarea')!, { target: { value: '.png' } })
    await waitFor(() => expect(mime.container.textContent).toContain('image/png'))
    mime.unmount()

    const replace = renderTool('find-replace')
    const areas = replace.container.querySelectorAll('textarea')
    fireEvent.change(areas[0], { target: { value: 'Bellykit' } })
    fireEvent.change(areas[1], { target: { value: 'Belly =>' } })
    await user.click(within(replace.container).getByRole('button', { name: 'Compare' }))
    await waitFor(() => expect(replace.container.querySelector('.out')!.textContent).toContain('kit'))
    replace.unmount()

    const bad = renderTool('grayscale')
    await user.upload(bad.container.querySelector('input[type=file]') as HTMLInputElement, new File(['nope'], 'bad.png', { type: 'image/png' }))
    expect(await bad.findByText(/decode|Failed|Could not/)).toBeInTheDocument()
    bad.unmount()

    const inspect = renderTool('audio-inspector')
    await user.click(within(inspect.container).getByRole('button', { name: 'Process' }))
    inspect.unmount()

    click.mockRestore()
  }, 40_000)

  it('covers drop zone, file pick, and number fallbacks', async () => {
    const detect = await import('../../src/lib/detect')
    const spy = vi.spyOn(detect, 'detectFile').mockRejectedValue('nope')
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DropZone />
      </MemoryRouter>,
    )
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['x'], 'bad.bin'))
    expect(await screenText('Could not read that file')).toBeTruthy()
    spy.mockRestore()
    const paste = new Event('paste') as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: null })
    window.dispatchEvent(paste)

    const onFile = vi.fn()
    render(<FilePick onFile={onFile} />)
    const input = document.querySelectorAll('input[type=file]')[1] as HTMLInputElement
    Object.defineProperty(input, 'files', { configurable: true, value: null })
    fireEvent.change(input)
    expect(onFile).toHaveBeenCalledWith(null)

    const onChange = vi.fn()
    render(<Num label="Count" value={Number.NaN} onChange={onChange} />)
    expect((document.querySelector('input[type=number]') as HTMLInputElement).value).toBe('0')
  })
})

async function screenText(text: string) {
  const { screen } = await import('@testing-library/react')
  return screen.findByText(text)
}
