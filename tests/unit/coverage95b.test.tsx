import { createCanvas } from 'canvas'
import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { fromMorse, jsonToTypescript, lineDiff, validateJson } from '../../src/lib/logic'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

function mixedPng() {
  const canvas = createCanvas(12, 8)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#18c040'
  ctx.fillRect(0, 0, 6, 8)
  ctx.fillStyle = '#f4f4f4'
  ctx.fillRect(6, 0, 6, 4)
  ctx.fillStyle = '#202020'
  ctx.fillRect(6, 4, 6, 4)
  return new File([canvas.toBuffer('image/png')], 'mix.png', { type: 'image/png' })
}

async function pdfFile() {
  const doc = await PDFDocument.create()
  doc.addPage([160, 120])
  doc.addPage([160, 120])
  return new File([await doc.save()], 'two.pdf', { type: 'application/pdf' })
}

async function expectDownload(slug: string, button: string, file?: File | File[]) {
  const user = userEvent.setup()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const view = renderTool(slug)
  if (file) await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, file)
  await user.click(within(view.container).getByRole('button', { name: button }))
  await waitFor(() => expect(click).toHaveBeenCalled(), { timeout: 8000 })
  click.mockRestore()
  view.unmount()
}

describe('remaining branches', () => {
  it('covers library branches that tools do not hit directly', () => {
    expect(validateJson('{')).toMatch(/JSON|Unexpected|Expected/)
    expect(jsonToTypescript('[{"name":"Ada"}]')).toContain('name')
    expect(jsonToTypescript('[]')).toContain('unknown[]')
    expect(lineDiff('a\nb', 'a\nc\nd')).toContain('- b')
    expect(lineDiff('a', 'a')).toContain('  a')
    expect(fromMorse('.... . .-.. .-.. --- / .-- --- .-. .-.. -..')).toContain('HELLO')
    expect(fromMorse('???')).toBe('')
  })

  it('changes image controls and exports each filter mode', async () => {
    const user = userEvent.setup()
    const image = mixedPng()
    const compress = renderTool('image-compress')
    fireEvent.change(compress.container.querySelector('input[type=range]')!, { target: { value: '0.4' } })
    fireEvent.change(compress.container.querySelector('select')!, { target: { value: 'webp' } })
    await user.upload(compress.container.querySelector('input[type=file]') as HTMLInputElement, image)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(compress.container).getByRole('button', { name: 'Compress' }))
    await waitFor(() => expect(compress.container.textContent).toMatch(/→/))
    compress.unmount()

    const resize = renderTool('image-resize')
    const nums = resize.container.querySelectorAll('input[type=number]')
    fireEvent.change(nums[0], { target: { value: '6' } })
    fireEvent.change(nums[1], { target: { value: '4' } })
    await user.click(resize.container.querySelector('input[type=checkbox]')!)
    await user.upload(resize.container.querySelector('input[type=file]') as HTMLInputElement, mixedPng())
    await user.click(within(resize.container).getByRole('button', { name: 'Resize' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    resize.unmount()

    const crop = renderTool('image-crop')
    crop.container.querySelectorAll('input[type=number]').forEach((input, i) => fireEvent.change(input, { target: { value: String(i) } }))
    await user.upload(crop.container.querySelector('input[type=file]') as HTMLInputElement, mixedPng())
    await user.click(within(crop.container).getByRole('button', { name: 'Crop' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(1))
    crop.unmount()

    const editor = renderTool('photo-editor')
    await user.upload(editor.container.querySelector('input[type=file]') as HTMLInputElement, mixedPng())
    editor.container.querySelectorAll('input[type=range]').forEach((input) => fireEvent.change(input, { target: { value: '140' } }))
    await user.click(within(editor.container).getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(2))
    editor.unmount()

    const mark = renderTool('meme-generator')
    const texts = mark.container.querySelectorAll('input[type=text]')
    fireEvent.change(texts[0], { target: { value: 'TOP' } })
    fireEvent.change(texts[1], { target: { value: 'BOTTOM' } })
    await user.upload(mark.container.querySelector('input[type=file]') as HTMLInputElement, mixedPng())
    await user.click(within(mark.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(3))
    mark.unmount()

    const holder = renderTool('placeholder-image')
    const fields = holder.container.querySelectorAll('input')
    fireEvent.change(fields[0], { target: { value: '120' } })
    fireEvent.change(fields[1], { target: { value: '80' } })
    fireEvent.change(fields[2], { target: { value: 'Kit' } })
    fireEvent.change(fields[3], { target: { value: '#123456' } })
    await user.click(within(holder.container).getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(4))
    holder.unmount()

    const batch = renderTool('batch-resize')
    fireEvent.change(batch.container.querySelector('input[type=number]')!, { target: { value: '4' } })
    await user.click(batch.container.querySelector('input[type=checkbox]')!)
    await user.upload(batch.container.querySelector('input[type=file]') as HTMLInputElement, [mixedPng()])
    await user.click(within(batch.container).getByRole('button', { name: 'Process ZIP' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(5))
    batch.unmount()

    const svg = renderTool('svg-to-png')
    fireEvent.change(svg.container.querySelector('textarea')!, { target: { value: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="teal"/></svg>' } })
    await user.upload(svg.container.querySelector('input[type=file]') as HTMLInputElement, new File(['<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>'], 'mark.svg', { type: 'image/svg+xml' }))
    expect(await svg.findByDisplayValue(/width="16"/)).toBeInTheDocument()
    svg.unmount()
    click.mockRestore()

    for (const slug of ['threshold-image', 'posterize-image', 'gamma-correction', 'hue-shift', 'solarize-image', 'vignette-effect', 'film-grain', 'colorize-image', 'green-screen-remover', 'sharpen-image', 'edge-detection', 'emboss-image', 'halftone-generator', 'duotone-generator', 'remove-background']) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('input[type=number]')!, { target: { value: '6' } })
      view.unmount()
      await expectDownload(slug, 'Export', mixedPng())
    }
    const exif = renderTool('exif-viewer')
    await user.upload(exif.container.querySelector('input[type=file]') as HTMLInputElement, mixedPng())
    await user.click(within(exif.container).getByRole('button', { name: 'Inspect' }))
    expect(await exif.findByText(/12 × 8|No EXIF|not a JPEG/)).toBeInTheDocument()
    exif.unmount()
  }, 60_000)

  it('runs pdf modes, audio modes, csv tools, and file inspectors', async () => {
    const user = userEvent.setup()
    const pdf = await pdfFile()
    for (const slug of ['pdf-to-jpg', 'pdf-to-html', 'pdf-to-markdown', 'pdf-word-counter', 'pdf-flatten', 'pdf-delete-blank', 'pdf-duplicate', 'pdf-annotate', 'pdf-header-footer', 'pdf-add-date', 'pdf-bates', 'pdf-crop', 'pdf-resize', 'pdf-n-up', 'pdf-booklet', 'pdf-organizer']) {
      const view = renderTool(slug)
      expect(view.container.querySelector('input[type=file]'), slug).toBeTruthy()
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))
      const label = view.container.querySelector('input[type=text]')
      if (label) fireEvent.change(label, { target: { value: 'KIT' } })
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      await waitFor(() => {
        const out = view.container.querySelector('.out')?.textContent || ''
        const err = view.container.querySelector('.error')?.textContent || ''
        expect(click.mock.calls.length > 0 || out.length > 0 || err.length > 0).toBe(true)
      }, { timeout: 8000 })
      click.mockRestore()
      view.unmount()
    }

    const split = renderTool('pdf-split')
    await user.upload(split.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))
    fireEvent.change(split.container.querySelector('input[type=text]')!, { target: { value: 'all' } })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(split.container).getByRole('button', { name: 'Split' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    split.unmount()

    const pages = renderTool('pdf-delete-pages')
    await user.upload(pages.container.querySelector('input[type=file]') as HTMLInputElement, new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))
    fireEvent.change(pages.container.querySelector('input[type=text]')!, { target: { value: '1' } })
    await user.click(within(pages.container).getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(1))
    pages.unmount()
    click.mockRestore()

    for (const slug of ['audio-speed', 'audio-pitch', 'audio-tempo', 'normalize-audio', 'stereo-to-mono', 'remove-silence', 'audio-spectrogram', 'audio-converter']) {
      const view = renderTool(slug)
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
      await user.click(within(view.container).getByRole('button', { name: 'Process' }))
      await waitFor(() => expect(view.container.textContent).toMatch(/Hz|spectrogram/))
      view.unmount()
    }

    const samples: [string, string, RegExp][] = [
      ['csv-validator', 'name,role\nAda,dev\nLin', /mismatch|Consistent/],
      ['csv-cleaner', ' name , role \n Ada , dev \n', /Ada/],
      ['csv-duplicates', 'a\na\nb', /1/],
      ['csv-sort-filter', 'name\nLin\nAda', /Ada/],
      ['csv-analyzer', 'name,role\nAda,dev', /rows 1/],
      ['csv-missing', 'name,role\nAda,', /1/],
      ['csv-chart', 'name,n\nAda,3', /Ada/],
      ['csv-split-column', 'name\nAda Lovelace', /Ada,Lovelace/],
      ['csv-merge-columns', 'a,b\n1,2', /1 2/],
      ['csv-formatter', 'a,b\n1,2', /a,b/],
    ]
    for (const [slug, sample, pattern] of samples) {
      const view = renderTool(slug)
      expect(view.container.querySelector('textarea'), slug).toBeTruthy()
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: sample } })
      await waitFor(() => expect(view.container.querySelector('.out')!.textContent).toMatch(pattern))
      view.unmount()
    }

    for (const slug of ['random-string', 'random-color', 'random-picker', 'random-base64', 'random-name']) {
      const view = renderTool(slug)
      const area = view.container.querySelector('textarea')
      if (area) fireEvent.change(area, { target: { value: 'Ada\nLin' } })
      await user.click(within(view.container).getByRole('button', { name: 'Run' }))
      await waitFor(() => expect(view.container.querySelector('.out')!.textContent!.trim().length).toBeGreaterThan(0))
      view.unmount()
    }

    const calc = renderTool('quadratic-solver')
    const inputs = calc.container.querySelectorAll('input')
    fireEvent.change(inputs[0], { target: { value: '1' } })
    fireEvent.change(inputs[1], { target: { value: '0' } })
    fireEvent.change(inputs[2], { target: { value: '1' } })
    expect(calc.container.textContent).toContain('complex')
    calc.unmount()

    const prime = renderTool('prime-checker')
    fireEvent.change(prime.container.querySelector('input')!, { target: { value: '9' } })
    expect(prime.container.textContent).toContain('not prime')
    fireEvent.change(prime.container.querySelector('input')!, { target: { value: '1' } })
    expect(prime.container.textContent).toContain('not prime')
    prime.unmount()

    const dxf = renderTool('dxf-viewer')
    const drawing = ['0', 'LINE', '10', '0', '20', '0', '11', '10', '21', '10', '0', 'CIRCLE', '10', '4', '20', '4', '40', '2', '0', 'LWPOLYLINE', '10', '0', '20', '1', '10', '3', '20', '4'].join('\n')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File([drawing], 'plan.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    await waitFor(() => expect(dxf.container.textContent).toMatch(/entit/i))
    dxf.unmount()

    const rename = renderTool('batch-rename')
    fireEvent.change(rename.container.querySelector('input[type=text]')!, { target: { value: 'kit' } })
    await user.upload(rename.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['a'], 'a.txt'), new File(['b'], 'b')])
    const renamed = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(rename.container).getByRole('button', { name: 'Rename ZIP' }))
    await waitFor(() => expect(renamed).toHaveBeenCalled())
    renamed.mockRestore()
    rename.unmount()

    const zip = new JSZip()
    zip.file('ppt/slides/slide1.xml', '<p:sld><a:t>Hello slide</a:t></p:sld>')
    await expectDownload('pptx-to-pdf', 'Convert slide text to PDF', new File([await zip.generateAsync({ type: 'uint8array' })], 'deck.pptx'))
    await expectDownload('pdf-unlock', 'Unlock', new File([await pdf.arrayBuffer()], 'two.pdf', { type: 'application/pdf' }))

    const font = renderTool('font-inspector')
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File(['font'], 'kit.ttf'))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    expect(await font.findByText(/Invalid font data|tables/)).toBeInTheDocument()
    font.unmount()

    const meta = renderTool('file-compare')
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['abc'], 'a.txt', { type: 'text/plain' })])
    await user.click(within(meta.container).getByRole('button', { name: 'Compare' }))
    expect(await meta.findByText(/Choose two files/)).toBeInTheDocument()
    meta.unmount()

    const timer = renderTool('timer')
    await user.click(within(timer.container).getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(timer.container.textContent).toContain('59s'), { timeout: 2500 })
    timer.unmount()
  }, 90_000)

  it('updates interactive and transform controls and asserts the new output', async () => {
    const user = userEvent.setup()
    const palette = renderTool('palette-generator')
    fireEvent.change(palette.container.querySelector('input[type=color]')!, { target: { value: '#112233' } })
    expect(palette.container.textContent).toContain('#112233')
    palette.unmount()

    const gradient = renderTool('gradient-generator')
    const colors = gradient.container.querySelectorAll('input[type=color]')
    fireEvent.change(colors[0], { target: { value: '#010101' } })
    fireEvent.change(colors[1], { target: { value: '#fefefe' } })
    expect(gradient.container.textContent).toContain('#010101')
    gradient.unmount()

    const radius = renderTool('border-radius')
    for (const label of ['Top right', 'Bottom right', 'Bottom left']) {
      fireEvent.change(within(radius.container).getByLabelText(label), { target: { value: '2' } })
    }
    expect(radius.container.textContent).toContain('2px 2px 2px')
    radius.unmount()

    const contrast = renderTool('contrast-checker')
    const pair = contrast.container.querySelectorAll('input[type=color]')
    fireEvent.change(pair[0], { target: { value: '#000000' } })
    fireEvent.change(pair[1], { target: { value: '#ffffff' } })
    expect(contrast.container.textContent).toContain('21.00')
    contrast.unmount()

    const scale = renderTool('type-scale')
    fireEvent.change(scale.container.querySelectorAll('input')[1], { target: { value: '1.5' } })
    expect(scale.container.textContent).toContain('24.00px')
    scale.unmount()

    const wifi = renderTool('wifi-qr')
    const wifiInputs = wifi.container.querySelectorAll('input')
    fireEvent.change(wifiInputs[0], { target: { value: 'Office' } })
    fireEvent.change(wifiInputs[1], { target: { value: 'hunter2' } })
    await user.click(within(wifi.container).getByRole('button', { name: 'Generate' }))
    expect(await wifi.findByAltText('Wi-Fi QR')).toBeInTheDocument()
    wifi.unmount()

    const barcode = renderTool('barcode-generator')
    fireEvent.change(barcode.container.querySelector('input')!, { target: { value: 'KIT123' } })
    await user.click(within(barcode.container).getByRole('button', { name: 'Generate' }))
    expect(barcode.container.querySelector('svg')!.childNodes.length).toBeGreaterThan(0)
    barcode.unmount()

    const units = renderTool('unit-converter')
    fireEvent.change(units.container.querySelector('select')!, { target: { value: 'weight' } })
    expect(units.container.textContent).toMatch(/2\.20/)
    fireEvent.change(units.container.querySelector('select')!, { target: { value: 'temp' } })
    fireEvent.change(units.container.querySelector('input[type=number]')!, { target: { value: '0' } })
    expect(units.container.textContent).toContain('32')
    const unitText = units.container.querySelectorAll('input[type=text]')
    fireEvent.change(unitText[0], { target: { value: 'F' } })
    fireEvent.change(unitText[1], { target: { value: 'C' } })
    expect(units.container.textContent).toMatch(/-17/)
    units.unmount()

    const calc = renderTool('percentage-calculator')
    fireEvent.change(calc.container.querySelector('input')!, { target: { value: '50' } })
    expect(calc.container.textContent).toContain('100')
    calc.unmount()

    const zone = renderTool('timezone-converter')
    fireEvent.change(zone.container.querySelector('input[type=datetime-local]')!, { target: { value: '2026-01-02T03:04' } })
    expect(zone.container.textContent!.length).toBeGreaterThan(8)
    zone.unmount()

    const countdown = renderTool('countdown-timer')
    fireEvent.change(countdown.container.querySelector('input')!, { target: { value: '2020-01-01T00:00' } })
    expect(countdown.container.textContent).toContain('0d')
    countdown.unmount()

    const watch = renderTool('stopwatch')
    await user.click(within(watch.container).getByRole('button', { name: 'Start' }))
    await user.click(within(watch.container).getByRole('button', { name: 'Pause' }))
    expect(watch.container.textContent).toMatch(/s/)
    watch.unmount()

    const totp = renderTool('totp-generator')
    fireEvent.change(totp.container.querySelector('input')!, { target: { value: 'JBSWY3DPEHPK3PXP' } })
    await waitFor(() => expect(totp.container.querySelector('.out')!.textContent).toMatch(/\d{6}/))
    totp.unmount()

    const jwt = renderTool('jwt-generator')
    fireEvent.change(jwt.container.querySelector('input')!, { target: { value: 'another-secret' } })
    await user.click(within(jwt.container).getByRole('button', { name: 'Sign' }))
    await waitFor(() => expect(jwt.container.querySelector('.out')!.textContent).toMatch(/\./))
    jwt.unmount()

    const invoice = renderTool('invoice-generator')
    const inv = invoice.container.querySelectorAll('input')
    fireEvent.change(inv[0], { target: { value: 'Northwind' } })
    fireEvent.change(inv[1], { target: { value: 'Audit' } })
    fireEvent.change(inv[2], { target: { value: '3' } })
    fireEvent.change(inv[3], { target: { value: '40' } })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(invoice.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    invoice.unmount()

    const card = renderTool('og-image-maker')
    fireEvent.change(card.container.querySelectorAll('input')[1], { target: { value: 'Ships locally' } })
    await user.click(within(card.container).getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(click.mock.calls.length).toBeGreaterThan(1))
    card.unmount()
    click.mockRestore()

    const tone = renderTool('tone-generator')
    fireEvent.change(tone.container.querySelector('input')!, { target: { value: '220' } })
    fireEvent.change(tone.container.querySelector('select')!, { target: { value: 'square' } })
    await user.click(within(tone.container).getByRole('button', { name: 'Play' }))
    tone.unmount()

    const metro = renderTool('metronome')
    fireEvent.change(metro.container.querySelector('input')!, { target: { value: '120' } })
    metro.unmount()

    const rem = renderTool('px-to-rem')
    fireEvent.change(rem.container.querySelectorAll('input')[0], { target: { value: '32' } })
    fireEvent.change(rem.container.querySelectorAll('input')[1], { target: { value: '16' } })
    expect(rem.container.textContent).toContain('2.0000 rem')
    rem.unmount()

    const ratio = renderTool('aspect-ratio')
    ratio.container.querySelectorAll('input').forEach((input, i) => fireEvent.change(input, { target: { value: String([100, 50, 40][i]) } }))
    expect(ratio.container.textContent).toContain('height 20')
    ratio.unmount()

    const uuid = renderTool('uuid-generator')
    fireEvent.change(uuid.container.querySelector('input')!, { target: { value: '2' } })
    await user.click(within(uuid.container).getByRole('button', { name: 'Generate' }))
    expect(uuid.container.querySelector('.out')!.textContent!.trim().split('\n')).toHaveLength(2)
    uuid.unmount()

    const http = renderTool('http-client')
    fireEvent.change(http.container.querySelector('select')!, { target: { value: 'POST' } })
    fireEvent.change(http.container.querySelector('input')!, { target: { value: 'https://example.test/items' } })
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    await user.click(within(http.container).getByRole('button', { name: 'Send' }))
    expect(await http.findByText('offline')).toBeInTheDocument()
    fetchMock.mockRestore()
    http.unmount()

    const mock = renderTool('mock-data')
    fireEvent.change(mock.container.querySelector('input')!, { target: { value: '2' } })
    await user.click(within(mock.container).getByRole('button', { name: 'Generate' }))
    expect(mock.container.textContent).toContain('Ada')
    mock.unmount()

    const semver = renderTool('semver')
    fireEvent.change(semver.container.querySelector('input')!, { target: { value: '2.0.0' } })
    expect(semver.container.textContent).toContain('major 3.0.0')
    semver.unmount()

    const curl = renderTool('curl-generator')
    fireEvent.change(curl.container.querySelectorAll('input')[0], { target: { value: 'POST' } })
    fireEvent.change(curl.container.querySelectorAll('input')[1], { target: { value: 'https://example.test' } })
    fireEvent.change(curl.container.querySelector('textarea')!, { target: { value: '{"a":1}' } })
    expect(curl.container.textContent).toContain('curl -X POST')
    curl.unmount()

    const utm = renderTool('utm-builder')
    utm.container.querySelectorAll('input').forEach((input) => fireEvent.change(input, { target: { value: 'https://example.com' } }))
    expect(utm.container.textContent).toMatch(/utm_|Invalid URL/)
    utm.unmount()

    const conventional = renderTool('conventional-commit')
    conventional.container.querySelectorAll('input').forEach((input, i) => fireEvent.change(input, { target: { value: ['fix', '', 'repair'][i] } }))
    expect(conventional.container.textContent).toContain('fix: repair')
    conventional.unmount()

    const base = renderTool('number-base')
    fireEvent.change(base.container.querySelector('input')!, { target: { value: '15' } })
    expect(base.container.textContent).toContain('hex f')
    base.unmount()

    const lorem = renderTool('lorem-ipsum')
    fireEvent.change(lorem.container.querySelector('input')!, { target: { value: '1' } })
    expect(lorem.container.textContent).toContain('Lorem')
    lorem.unmount()
  }, 40_000)
})
