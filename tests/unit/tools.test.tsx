import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOLS } from '../../src/catalog'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { stageFile } from '../../src/lib/storage'

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function pdfFile(name = 'doc.pdf') {
  const doc = await PDFDocument.create()
  doc.addPage([200, 200])
  doc.addPage([200, 200])
  return new File([await doc.save()], name, { type: 'application/pdf' })
}

function pngFile() {
  return new File([PNG], 'pixel.png', { type: 'image/png' })
}

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  expect(Comp, slug).toBeTruthy()
  return render(<Comp />)
}

describe('catalog tools', () => {
  it('loads a staged file only for a handoff URL', async () => {
    await stageFile({ name: 'pixel.png', type: 'image/png', size: PNG.length, blob: new Blob([PNG], { type: 'image/png' }), detected: 'image' })
    window.history.replaceState({}, '', '/tools/image-compress?handoff=1')
    renderTool('image-compress')
    expect(await screen.findByText('pixel.png')).toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })

  it('registers a component for every catalog tool', () => {
    for (const tool of TOOLS) expect(TOOL_COMPONENTS[tool.slug], tool.slug).toBeTypeOf('function')
  })

  it('runs representative text, data, and calculator tools', async () => {
    const user = userEvent.setup()
    const cases: [string, string, string][] = [
      ['json-formatter', '{"b":1}', '"b"'],
      ['json-minifier', '{ "a": 1 }', '{"a":1}'],
      ['csv-to-json', 'name\nAda', 'Ada'],
      ['slug-generator', 'Hello Belly', 'hello-belly'],
      ['rot13', 'abc', 'nop'],
      ['lowercase', 'BellyKit', 'bellykit'],
      ['uppercase', 'BellyKit', 'BELLYKIT'],
      ['average-calculator', '', '4'],
      ['border-radius', '', 'border-radius: 16px 16px 16px 16px'],
      ['tip-calculator', '', 'tip 14.40'],
    ]
    for (const [slug, input, expected] of cases) {
      const view = renderTool(slug)
      if (input) fireEvent.change(view.container.querySelector('textarea')!, { target: { value: input } })
      await waitFor(() => expect(view.container.textContent).toContain(expected))
      view.unmount()
    }
  })

  it('generates passwords and rejects an invalid length', async () => {
    const user = userEvent.setup()
    renderTool('password-generator')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const first = document.querySelector('.out')!.textContent!.trim()
    expect(first).toHaveLength(20)
    await user.clear(screen.getByLabelText('Length'))
    await user.type(screen.getByLabelText('Length'), '0')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(screen.getByText(/Length must be a whole number/)).toBeInTheDocument()
    expect(document.querySelector('.out')!.textContent!.trim()).toBe('')
    for (const label of ['Uppercase', 'Lowercase', 'Digits', 'Symbols']) {
      await user.click(screen.getByLabelText(label))
    }
    await user.clear(screen.getByLabelText('Length'))
    await user.type(screen.getByLabelText('Length'), '12')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(screen.getByText(/character set/)).toBeInTheDocument()
  })

  it('hashes a file and builds a zip', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderTool('file-hash')
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['abc'], 'abc.txt'))
    await user.click(screen.getByRole('button', { name: 'Hash' }))
    expect(await screen.findByText(/MD5 900150983cd24fb0d6963f7d28e17f72/)).toBeInTheDocument()
    renderTool('zip-create')
    const zipInput = document.querySelectorAll('input[type=file]')[1] as HTMLInputElement
    await user.upload(zipInput, new File(['abc'], 'abc.txt'))
    await user.click(screen.getByRole('button', { name: 'Create ZIP' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    click.mockRestore()
  })

  it('merges pdfs and exports text to pdf', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderTool('pdf-merge')
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, [await pdfFile('a.pdf'), await pdfFile('b.pdf')])
    expect(screen.getByText('2 files selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Merge' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    renderTool('text-to-pdf')
    await user.click(screen.getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(1))
    click.mockRestore()
  })

  it('compresses an image and reads its dimensions', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderTool('image-compress')
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, pngFile())
    await user.click(screen.getByRole('button', { name: 'Compress' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    renderTool('image-dimensions')
    await user.upload(document.querySelectorAll('input[type=file]')[1] as HTMLInputElement, pngFile())
    expect(await screen.findByText(/16/)).toBeInTheDocument()
    click.mockRestore()
  })

  it('runs pdf page tools and file inspectors', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const pdf = await pdfFile()
    for (const [slug, label] of [['pdf-split', 'Split'], ['pdf-compress', 'Run'], ['pdf-rotate', 'Run'], ['pdf-extract', 'Apply'], ['pdf-delete-pages', 'Apply'], ['pdf-reorder', 'Apply'], ['pdf-reverse', 'Apply'], ['pdf-watermark', 'Stamp'], ['pdf-page-numbers', 'Run'], ['pdf-inspector', 'Inspect'], ['pdf-remove-metadata', 'Run']] as const) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, pdf)
      await user.click(view.getByRole('button', { name: label }))
      if (slug === 'pdf-inspector') expect(await view.findByText(/"pages": 2/)).toBeInTheDocument()
      view.unmount()
    }
    renderTool('hex-viewer')
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['abc'], 'abc.txt'))
    await user.click(screen.getByRole('button', { name: 'View' }))
    expect(await screen.findByText(/61 62 63/)).toBeInTheDocument()
    renderTool('file-inspector')
    await user.upload(document.querySelectorAll('input[type=file]')[1] as HTMLInputElement, new File(['abc'], 'abc.txt', { type: 'text/plain' }))
    await user.click(screen.getByRole('button', { name: 'Inspect' }))
    expect(await screen.findByText(/ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad/)).toBeInTheDocument()
    click.mockRestore()
  })

  it('exports resized, converted, and cropped images', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    for (const [slug, label] of [['image-resize', 'Resize'], ['jpg-to-png', 'Convert to PNG'], ['png-to-jpg', 'Convert to JPG'], ['image-crop', 'Crop'], ['image-rotate', 'Download PNG'], ['favicon-generator', 'Export ZIP']] as const) {
      const view = renderTool(slug)
      const input = view.container.querySelector('input[type=file]') as HTMLInputElement | null
      if (input) await user.upload(input, pngFile())
      const button = view.queryByRole('button', { name: label }) ?? view.container.querySelector('button.btn')
      if (button) await user.click(button)
      view.unmount()
    }
    expect(click).toHaveBeenCalled()
    renderTool('markdown-to-pdf')
    await user.click(screen.getByRole('button', { name: 'Export PDF' }))
    renderTool('pin-generator')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(document.querySelector('.out')!.textContent!.trim()).toMatch(/^\d{6}$/)
    click.mockRestore()
  })

  it('generates a qr code, barcode, and encrypted text', async () => {
    const user = userEvent.setup()
    renderTool('qr-generator')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByAltText('QR code')).toBeInTheDocument()
    renderTool('barcode-generator')
    await user.click(screen.getAllByRole('button').find((b) => b.textContent && b.textContent !== 'Copy')!)
    renderTool('encrypt-text')
    const areas = document.querySelectorAll('textarea')
    fireEvent.change(areas[0], { target: { value: 'secret' } })
    const password = document.querySelector('input[type=password], input[type=text]') as HTMLInputElement
    fireEvent.change(password, { target: { value: 'passphrase' } })
    await user.click(screen.getByRole('button', { name: 'Encrypt' }))
    await waitFor(() => expect(document.querySelector('.out')!.textContent!.trim().length).toBeGreaterThan(20))
    const zipView = renderTool('zip-extract')
    const zip = new JSZip()
    zip.file('hello.txt', 'hello')
    const blob = await zip.generateAsync({ type: 'blob' })
    await user.upload(zipView.container.querySelector('input[type=file]') as HTMLInputElement, new File([blob], 'a.zip', { type: 'application/zip' }))
    expect(await zipView.findByText('hello.txt')).toBeInTheDocument()
    const wifi = renderTool('wifi-qr')
    await user.click(within(wifi.container).getByRole('button', { name: 'Generate' }))
    expect(await wifi.findByAltText('Wi-Fi QR')).toBeInTheDocument()
    const gray = renderTool('grayscale')
    await user.upload(gray.container.querySelector('input[type=file]') as HTMLInputElement, pngFile())
    await user.click(gray.getByRole('button', { name: 'Download PNG' }))
    const rename = renderTool('batch-rename')
    await user.upload(rename.container.querySelector('input[type=file]') as HTMLInputElement, new File(['a'], 'a.txt'))
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(rename.getByRole('button', { name: 'Rename ZIP' }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    download.mockRestore()
    const fx = renderTool('threshold-image')
    await user.upload(fx.container.querySelector('input[type=file]') as HTMLInputElement, pngFile())
    const exportClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(fx.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(exportClick).toHaveBeenCalled())
    const batch = renderTool('batch-rotate')
    await user.upload(batch.container.querySelector('input[type=file]') as HTMLInputElement, [pngFile(), pngFile()])
    await user.click(within(batch.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(exportClick.mock.calls.length).toBeGreaterThan(1))
    const audio = renderTool('audio-fade')
    await user.upload(audio.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(audio.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(exportClick.mock.calls.length).toBeGreaterThan(2))
    exportClick.mockRestore()
  })

  it('exercises the remaining tools enough to show a control or result', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const skip = new Set(['json-formatter', 'json-minifier', 'csv-to-json', 'slug-generator', 'rot13', 'lowercase', 'uppercase', 'average-calculator', 'border-radius', 'tip-calculator', 'password-generator', 'file-hash', 'zip-create', 'pdf-merge', 'text-to-pdf', 'image-compress', 'image-dimensions'])
    for (const tool of TOOLS) {
      if (skip.has(tool.slug)) continue
      const view = renderTool(tool.slug)
      const root = view.container
      expect(root.querySelector('button, textarea, input, canvas, pre, video, select')).toBeTruthy()
      for (const area of root.querySelectorAll('textarea')) fireEvent.change(area, { target: { value: sampleFor(tool.slug) } })
      const button = [...root.querySelectorAll('button')].find((b) => b.textContent && !/copy|copied|start|pause|reset/i.test(b.textContent))
      if (button && !/pdf|audio|video|gif-maker|webcam|recorder|dxf|qr-scanner/.test(tool.slug)) {
        fireEvent.click(button)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      const fileInput = root.querySelector('input[type=file]') as HTMLInputElement | null
      if (fileInput) {
        const file = tool.slug.includes('pdf') || tool.categories.includes('pdf')
          ? await pdfFile()
          : tool.slug.includes('dxf')
            ? new File(['0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n0\n20\n0\n11\n10\n21\n10\n'], 'plan.dxf')
            : tool.categories.includes('media')
              ? new File(['wav'], 'clip.wav', { type: 'audio/wav' })
              : pngFile()
        await user.upload(fileInput, fileInput.multiple ? [file, file] : file)
      }
      view.unmount()
    }
    click.mockRestore()
  }, 120_000)
})

function sampleFor(slug: string) {
  if (slug.includes('json') || slug === 'json-path') return '{"user":{"name":"Ada"}}'
  if (slug.includes('csv') || slug.includes('tsv')) return 'name,n\nAda,1'
  if (slug.includes('yaml')) return 'name: Ada\n'
  if (slug.includes('xml') || slug.includes('html')) return '<root><item>Hi</item></root>'
  if (slug.includes('url') || slug.includes('utm') || slug.includes('github')) return 'https://example.com/a?utm_source=x'
  if (slug.includes('jwt')) return 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEiLCJleHAiOjQxMDI0NDQ4MDB9.sig'
  if (slug.includes('cron')) return '0 1 * * *'
  if (slug.includes('timestamp') || slug.includes('unix')) return '0'
  if (slug.includes('semver')) return '1.2.3'
  return 'Bellykit tools'
}
