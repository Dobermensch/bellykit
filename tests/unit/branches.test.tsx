import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { resolvePdfWorker, renderPdfPages } from '../../src/lib/pdf'
import {
  chmodFromFlags,
  convertTemp,
  fromMorse,
  jsonDiff,
  jsonToCsv,
  jsonToTypescript,
  toMorse,
  lineDiff,
  numberToWords,
  parseGithubUrl,
  sortKeys,
  subnetInfo,
  timestampInfo,
  tipBreakdown,
  ageFrom,
} from '../../src/lib/logic'
import { stageFile } from '../../src/lib/storage'

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

function png() {
  return new File([PNG], 'pixel.png', { type: 'image/png' })
}

async function pdf() {
  const doc = await PDFDocument.create()
  doc.addPage([160, 120])
  doc.addPage([160, 120])
  return new File([await doc.save()], 'doc.pdf', { type: 'application/pdf' })
}

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('branch outcomes', () => {
  it('covers remaining logic branches', () => {
    expect(sortKeys([1, { b: 1, a: 2 }])).toEqual([1, { a: 2, b: 1 }])
    expect(jsonDiff('{"a":1,"b":2}', '{"a":1}')).toContain('- b')
    expect(jsonToTypescript('{"n":null,"rows":[[1]]}')).toContain('null')
    expect(jsonToTypescript('{"n":null}')).toContain('null')
    expect(lineDiff('a', 'a\nb')).toContain('+ b')
    expect(lineDiff('a\nb', 'a')).toContain('- b')
    expect(subnetInfo('10.0.0.1/0').mask).toBe('0.0.0.0')
    expect(subnetInfo('10.0.0.1/31').hosts).toBe(2)
    expect(subnetInfo('10.0.0.1/32').hosts).toBe(1)
    expect(() => subnetInfo('10.0.0.1/99')).toThrow(/CIDR/)
    expect(chmodFromFlags(Array(9).fill(false)).octal).toBe('000')
    expect(tipBreakdown(10, 10, 0).each).toBe(11)
    expect(timestampInfo('2020-01-02T00:00:00.000Z').unix).toBeGreaterThan(0)
    expect(ageFrom('2020-06-15', new Date('2021-03-01')).months).toBe(8)
    expect(numberToWords(100)).toBe('one hundred')
    expect(numberToWords(1000)).toBe('one thousand')
    expect(numberToWords(1_000_000)).toBe('one million')
    expect(convertTemp(300, 'K', 'C')).toBeCloseTo(26.85)
    expect(convertTemp(10, 'C', 'C')).toBe(10)
    expect(parseGithubUrl('https://github.com/')).toEqual({ owner: '', repo: '', rest: '' })
  })

  it('resolves pdf worker urls and renders a page', async () => {
    expect(resolvePdfWorker('data:text/javascript,')).toBe('data:text/javascript,')
    const saved = (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    delete (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    expect(resolvePdfWorker('https://cdn.example/worker.mjs')).toBe('https://cdn.example/worker.mjs')
    expect(resolvePdfWorker('/worker.mjs')).toBe('/worker.mjs')
    ;(globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER = saved
    const doc = await PDFDocument.create()
    doc.addPage([80, 60])
    const pages = await renderPdfPages(new Blob([await doc.save()]))
    expect(pages[0].text).toBeDefined()
  })

  it('runs image effect modes and asserts a download', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const slugs = ['image-border', 'posterize-image', 'gamma-correction', 'hue-shift', 'solarize-image', 'vignette-effect', 'film-grain', 'colorize-image', 'green-screen-remover', 'edge-detection', 'emboss-image', 'photo-to-sketch', 'sharpen-image', 'halftone-generator', 'image-color-blindness', 'duotone-generator', 'image-viewer', 'threshold-image']
    for (const slug of slugs) {
      const view = renderTool(slug)
      const input = view.container.querySelector('input[type=file]')
      if (!input) throw new Error(`missing file input for ${slug}`)
      await user.upload(input as HTMLInputElement, png())
      await user.click(within(view.container).getByRole('button', { name: 'Export' }))
      view.unmount()
    }
    expect(click.mock.calls.length).toBe(slugs.length)
    click.mockRestore()
  })

  it('runs batch image modes', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    for (const slug of ['batch-crop', 'batch-compress', 'image-compare', 'image-split', 'screenshot-stitch-vertical', 'contact-sheet']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, [png(), png()])
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      view.unmount()
    }
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(4))
    click.mockRestore()
  })

  it('runs pdf modes that inspect, stamp, and render', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const file = await pdf()
    for (const slug of ['pdf-page-counter', 'pdf-word-counter', 'pdf-to-html', 'pdf-to-excel', 'pdf-to-png', 'pdf-to-jpg', 'pdf-flatten', 'pdf-redact', 'pdf-extract-odd-even', 'pdf-delete-blank', 'pdf-duplicate', 'pdf-bates', 'pdf-add-date', 'pdf-header-footer', 'pdf-sign', 'pdf-margins', 'pdf-resize', 'pdf-crop']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, file)
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      if (slug === 'pdf-page-counter') expect(await view.findByText(/"pages": 2/)).toBeInTheDocument()
      if (slug === 'pdf-word-counter') expect(await view.findByText(/Words:/)).toBeInTheDocument()
      view.unmount()
    }
    expect(click).toHaveBeenCalled()
    const split = renderTool('pdf-split')
    await user.click(within(split.container).getByRole('button', { name: 'Split' }))
    await user.upload(split.container.querySelector('input[type=file]') as HTMLInputElement, file)
    fireEvent.change(split.container.querySelector('input[type=text]')!, { target: { value: 'all' } })
    await user.click(within(split.container).getByRole('button', { name: 'Split' }))
    fireEvent.change(split.container.querySelector('input[type=text]')!, { target: { value: '2' } })
    await user.click(within(split.container).getByRole('button', { name: 'Split' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(2))
    click.mockRestore()
  })

  it('runs file, audio, and transform branches', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const zip = new JSZip()
    zip.file('folder/', '')
    zip.file('nested/hello.txt', 'hello')
    const blob = await zip.generateAsync({ type: 'blob' })
    const extract = renderTool('zip-extract')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, new File([blob], 'a.zip', { type: 'application/zip' }))
    expect(await extract.findByText('nested/hello.txt')).toBeInTheDocument()
    await user.click(within(extract.container).getByRole('button', { name: 'Download files' }))
    await waitFor(() => expect(click).toHaveBeenCalled())

    const hex = renderTool('hex-viewer')
    await user.upload(hex.container.querySelector('input[type=file]') as HTMLInputElement, new File([Uint8Array.from([1, 65])], 'bin.dat'))
    await user.click(within(hex.container).getByRole('button', { name: 'View' }))
    expect(await hex.findByText(/\.A/)).toBeInTheDocument()

    const dup = renderTool('duplicate-files')
    await user.upload(dup.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['same'], 'a.txt'), new File(['same'], 'b.txt')])
    await user.click(within(dup.container).getByRole('button', { name: 'Scan' }))
    expect(await dup.findByText(/a.txt, b.txt/)).toBeInTheDocument()

    const rename = renderTool('batch-rename')
    await user.upload(rename.container.querySelector('input[type=file]') as HTMLInputElement, new File(['a'], 'README'))
    await user.click(within(rename.container).getByRole('button', { name: 'Rename ZIP' }))

    const dxf = renderTool('dxf-viewer')
    const drawing = ['0', 'SECTION', '0', 'LINE', '10', '0', '20', '0', '11', '4', '21', '4', '0', 'CIRCLE', '10', '2', '20', '2', '40', '1', '0', 'LWPOLYLINE', '10', '0', '20', '1', '10', '3', '0', 'ENDSEC'].join('\n')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File([drawing], 'plan.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/entities/)).toBeInTheDocument()

    for (const slug of ['audio-inspector', 'audio-waveform', 'audio-trimmer', 'audio-volume', 'reverse-audio']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      expect(await view.findByText(/Hz/)).toBeInTheDocument()
      view.unmount()
    }

    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelectorAll('input')[0], { target: { value: '(' } })
    expect(regex.container.textContent).toMatch(/Invalid|Unterminated|regular expression/i)

    const js = renderTool('js-playground')
    fireEvent.change(js.container.querySelector('textarea')!, { target: { value: 'return 7' } })
    await user.click(within(js.container).getByRole('button', { name: 'Run' }))
    expect(await js.findByText('7')).toBeInTheDocument()
    fireEvent.change(js.container.querySelector('textarea')!, { target: { value: 'throw 3' } })
    await user.click(within(js.container).getByRole('button', { name: 'Run' }))
    expect(await js.findByText('3')).toBeInTheDocument()

    const ignore = renderTool('gitignore')
    await user.click(within(ignore.container).getByLabelText('Node'))
    await user.click(within(ignore.container).getByLabelText('Python'))
    expect(ignore.container.textContent).toContain('__pycache__')

    const chmod = renderTool('chmod-calculator')
    await user.click(within(chmod.container).getByLabelText('uw'))
    expect(chmod.container.textContent).toContain('555')

    const ip = renderTool('ip-converter')
    fireEvent.change(ip.container.querySelector('textarea')!, { target: { value: '1.2.3.4' } })
    await waitFor(() => expect(ip.container.textContent).toContain('16909060'))
    fireEvent.change(ip.container.querySelector('textarea')!, { target: { value: '16909060' } })
    await waitFor(() => expect(ip.container.querySelector('.out')!.textContent).toContain('1.2.3.4'))

    const mime = renderTool('mime-lookup')
    fireEvent.change(mime.container.querySelector('textarea')!, { target: { value: 'png' } })
    await waitFor(() => expect(mime.container.textContent).toContain('image/png'))

    const units = renderTool('unit-converter')
    await user.selectOptions(units.container.querySelector('select')!, 'weight')
    expect(units.container.textContent).toContain('2.204')
    await user.selectOptions(units.container.querySelector('select')!, 'temp')
    expect(units.container.textContent).toContain('33.8')

    const roman = renderTool('roman-numerals')
    fireEvent.change(roman.container.querySelector('input')!, { target: { value: 'XIV' } })
    expect(roman.container.textContent).toContain('14')

    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok', { status: 201, statusText: 'Created' })))
    const http = renderTool('http-client')
    await user.selectOptions(http.container.querySelector('select')!, 'POST')
    await user.click(within(http.container).getByRole('button', { name: 'Send' }))
    expect(await http.findByText(/201 Created/)).toBeInTheDocument()
    vi.stubGlobal('fetch', vi.fn(async () => { throw 'offline' }))
    await user.click(within(http.container).getByRole('button', { name: 'Send' }))
    expect(await http.findByText(/CORS|offline|failed/i)).toBeInTheDocument()
    vi.unstubAllGlobals()
    click.mockRestore()
  })

  it('covers remaining easy branches', async () => {
    const user = userEvent.setup()
    expect(jsonToCsv('{"name":"Ada"}')).toContain('Ada')
    expect(toMorse('A !')).toContain('.-')
    expect(fromMorse('.- ....')).toContain('A')
    expect(jsonToTypescript('[{"name":"Ada"}]')).toContain('interface')
    const jpeg = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0))
    const { imagesToPdf, loadPdf } = await import('../../src/lib/pdf')
    expect((await loadPdf(await imagesToPdf([new Blob([jpeg], { type: 'image/jpeg' })]))).getPageCount()).toBe(1)

    const { Layout } = await import('../../src/components/Layout')
    const { MemoryRouter, Route, Routes } = await import('react-router-dom')
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await user.keyboard('{Control>}k{/Control}')
    expect(screen.getByPlaceholderText('Search Bellykit tools')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByPlaceholderText('Search Bellykit tools')).not.toBeInTheDocument()

    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelector('textarea')!, { target: { value: '!!!' } })
    expect(regex.container.textContent).toContain('No matches')

    const barcode = renderTool('barcode-generator')
    await user.click(within(barcode.container).getByRole('button', { name: 'Generate' }))
    expect(barcode.container.querySelector('svg')).toBeTruthy()

    const scan = renderTool('qr-scanner')
    await user.click(within(scan.container).getByRole('button', { name: 'Scan' }))
    await user.upload(scan.container.querySelector('input[type=file]') as HTMLInputElement, png())
    await user.click(within(scan.container).getByRole('button', { name: 'Scan' }))
    expect(await scan.findByText('No QR code found')).toBeInTheDocument()

    const decrypt = renderTool('decrypt-text')
    fireEvent.change(decrypt.container.querySelector('textarea')!, { target: { value: 'nope' } })
    fireEvent.change(decrypt.container.querySelector('input[type=password]')!, { target: { value: 'pw' } })
    await user.click(within(decrypt.container).getByRole('button', { name: 'Decrypt' }))
    expect(await decrypt.findByText(/Could not decrypt/)).toBeInTheDocument()

    const resize = renderTool('image-resize')
    await user.upload(resize.container.querySelector('input[type=file]') as HTMLInputElement, png())
    await user.click(within(resize.container).getByLabelText(/lock ratio/))
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(resize.container).getByRole('button', { name: 'Resize' }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    download.mockRestore()

    const merge = renderTool('pdf-merge')
    await user.click(within(merge.container).getByRole('button', { name: 'Merge' }))
    const inspect = renderTool('pdf-inspector')
    await user.click(within(inspect.container).getByRole('button', { name: 'Inspect' }))
    expect(inspect.container.textContent).not.toContain('"pages"')
    const hash = renderTool('file-hash')
    await user.click(within(hash.container).getByRole('button', { name: 'Hash' }))
    expect(hash.container.textContent).not.toContain('SHA-256')
    const compress = renderTool('image-compress')
    await user.click(within(compress.container).getByRole('button', { name: 'Compress' }))
    expect(compress.container.textContent).not.toContain('→')
  })

  it('loads staged files for handoff branches', async () => {
    await stageFile({ name: 'notes.pdf', type: '', size: 4, blob: new Blob(['%PDF']), detected: 'pdf' })
    window.history.replaceState({}, '', '/tools/pdf-split?handoff=1')
    const split = renderTool('pdf-split')
    expect(await split.findByText('notes.pdf')).toBeInTheDocument()
    await stageFile({ name: 'photo', type: '', size: PNG.length, blob: new Blob([PNG]), detected: 'image' })
    window.history.replaceState({}, '', '/tools/images-to-pdf?handoff=1')
    renderTool('images-to-pdf')
    expect(screen.queryByText('1 files selected')).not.toBeInTheDocument()
    window.history.replaceState({}, '', '/')
  })
})
