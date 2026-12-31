import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallPrompt } from '../../src/components/InstallPrompt'
import { Layout } from '../../src/components/Layout'
import { CopyBtn, DualTool, FilePick, Num, TransformTool, Txt, useStagedFile, useStagedFiles } from '../../src/tools/kit'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { clearStagedFile, stageFile } from '../../src/lib/storage'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  expect(Comp, slug).toBeTypeOf('function')
  return render(<Comp />)
}

async function png(name = 'sample.png') {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(32, 20)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#eeeeee'
  ctx.fillRect(0, 0, 32, 20)
  ctx.fillStyle = '#113333'
  ctx.fillRect(3, 3, 10, 10)
  return new File([canvas.toBuffer('image/png')], name, { type: 'image/png' })
}

async function pdfFile(name = 'doc.pdf') {
  const doc = await PDFDocument.create()
  doc.addPage([240, 180])
  doc.addPage([240, 180])
  return new File([await doc.save()], name, { type: 'application/pdf' })
}

function StagedProbe({ accept }: { accept?: (file: File) => boolean }) {
  const [file] = useStagedFile(accept)
  return <div>{file?.name ?? 'none'}</div>
}

function StagedFilesProbe({ accept }: { accept?: (file: File) => boolean }) {
  const [files] = useStagedFiles(accept)
  return <div>{files.map((file) => file.name).join(',') || 'none'}</div>
}

describe('remaining UI branches', () => {
  it('covers layout search, install dismiss, kit helpers, and staged handoff misses', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14)', platform: 'Linux', maxTouchPoints: 0, clipboard: { writeText: vi.fn(async () => {}) } })
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const prompt = vi.fn(async () => {})
    render(<InstallPrompt />)
    const event = new Event('beforeinstallprompt') as Event & { prompt: typeof prompt; userChoice: Promise<{ outcome: string }> }
    event.prompt = prompt
    event.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(event)
    await user.click(await screen.findByRole('button', { name: 'Install' }))
    expect(prompt).toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    )
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByPlaceholderText('Search Bellykit tools')
    fireEvent.click(dialog.closest('.modal')!)
    fireEvent.change(dialog, { target: { value: 'jwt' } })
    fireEvent.keyDown(dialog, { key: 'Enter' })
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    fireEvent.keyDown(window, { key: 'Escape' })

    const onFiles = vi.fn()
    const pick = render(<FilePick multiple onFiles={onFiles} />)
    fireEvent.change(pick.container.querySelector('input')!, { target: { files: [] } })
    expect(onFiles).toHaveBeenCalledWith([])
    pick.unmount()

    const copy = render(<CopyBtn text="hello" />)
    fireEvent.click(copy.getByRole('button', { name: 'Copy' }))
    expect(await copy.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(await copy.findByRole('button', { name: 'Copy' }, { timeout: 2000 })).toBeInTheDocument()
    copy.unmount()

    render(<Num label="Count" value={Number.NaN} onChange={() => {}} />)
    expect(screen.getByLabelText('Count')).toHaveValue(0)
    render(<Txt label="Name" value="Bellykit" onChange={() => {}} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kit' } })

    render(<TransformTool run={() => { throw 'plain failure' }} />)
    fireEvent.change(document.querySelector('textarea')!, { target: { value: 'x' } })
    expect(await screen.findByText('plain failure')).toBeInTheDocument()

    render(<DualTool run={() => { throw 'nope' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }))
    expect(await screen.findByText('Could not compare those inputs')).toBeInTheDocument()

    await clearStagedFile()
    window.history.replaceState({}, '', '/tools/image-compress?handoff=1')
    const empty = render(<StagedProbe />)
    await waitFor(() => expect(empty.getByText('none')).toBeInTheDocument())
    empty.unmount()

    await stageFile({ name: 'notes.txt', type: 'text/plain', size: 4, blob: new Blob(['note']), detected: 'text' })
    const rejected = render(<StagedProbe accept={(file) => file.type.startsWith('image/')} />)
    await waitFor(() => expect(rejected.getByText('none')).toBeInTheDocument())
    rejected.unmount()

    await stageFile({ name: 'notes.txt', type: 'text/plain', size: 4, blob: new Blob(['note']), detected: 'text' })
    const rejectedFiles = render(<StagedFilesProbe accept={(file) => file.type.startsWith('image/')} />)
    await waitFor(() => expect(rejectedFiles.getByText('none')).toBeInTheDocument())
    rejectedFiles.unmount()

    await clearStagedFile()
    const emptyFiles = render(<StagedFilesProbe />)
    await waitFor(() => expect(emptyFiles.getByText('none')).toBeInTheDocument())
  })

  it('exercises image, pdf, file, and interactive tool controls', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const image = await png()

    const crop = renderTool('image-crop')
    await user.upload(crop.container.querySelector('input[type=file]') as HTMLInputElement, image)
    const cropInputs = crop.container.querySelectorAll('input[type=number]')
    fireEvent.change(cropInputs[0], { target: { value: '1' } })
    fireEvent.change(cropInputs[1], { target: { value: '1' } })
    fireEvent.change(cropInputs[2], { target: { value: '8' } })
    fireEvent.change(cropInputs[3], { target: { value: '8' } })
    await user.click(within(crop.container).getByRole('button', { name: 'Crop' }))
    crop.unmount()

    const convert = renderTool('image-convert')
    await user.upload(convert.container.querySelector('input[type=file]') as HTMLInputElement, image)
    await user.click(within(convert.container).getByRole('button', { name: /Convert/ }))
    convert.unmount()

    const rounded = renderTool('rounded-corners')
    await user.upload(rounded.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await waitFor(() => expect(rounded.container.querySelector('img.preview')).toBeTruthy())
    await user.click(within(rounded.container).getByRole('button', { name: 'Download PNG' }))
    rounded.unmount()

    const editor = renderTool('photo-editor')
    await user.upload(editor.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    for (const slider of editor.container.querySelectorAll('input[type=range]')) {
      fireEvent.change(slider, { target: { value: '120' } })
    }
    await user.click(within(editor.container).getByRole('button', { name: 'Download' }))
    editor.unmount()

    const meme = renderTool('meme-generator')
    const memeInputs = meme.container.querySelectorAll('input[type=text]')
    fireEvent.change(memeInputs[0], { target: { value: 'TOP' } })
    fireEvent.change(memeInputs[1], { target: { value: 'BOTTOM' } })
    await user.upload(meme.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await user.click(within(meme.container).getByRole('button', { name: 'Export' }))
    meme.unmount()

    const watermark = renderTool('image-watermark')
    fireEvent.change(watermark.container.querySelector('input[type=text]')!, { target: { value: 'MARK' } })
    watermark.unmount()

    const dims = renderTool('image-dimensions')
    await user.upload(dims.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    expect(await dims.findByText(/32 × 20/)).toBeInTheDocument()
    dims.unmount()

    const b64 = renderTool('image-to-base64')
    await user.upload(b64.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await user.click(within(b64.container).getByRole('button', { name: 'Encode' }))
    await waitFor(() => expect(b64.container.querySelector('.out')!.textContent).toMatch(/data:/))
    b64.unmount()

    const favicon = renderTool('favicon-generator')
    await user.upload(favicon.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    favicon.unmount()

    const ascii = renderTool('image-to-ascii')
    await user.upload(ascii.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await user.click(within(ascii.container).getByRole('button', { name: 'Convert' }))
    ascii.unmount()

    const svg = renderTool('svg-to-png')
    const svgFile = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'mark.svg', { type: 'image/svg+xml' })
    await user.upload(svg.container.querySelector('input[type=file]') as HTMLInputElement, svgFile)
    fireEvent.change(svg.container.querySelector('textarea')!, { target: { value: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>' } })
    await user.click(within(svg.container).getByRole('button', { name: 'Export PNG' }))
    svg.unmount()

    const gray = renderTool('grayscale')
    await user.click(within(gray.container).getByRole('button', { name: 'Download PNG' }))
    gray.unmount()

    const broken = renderTool('image-rotate')
    const bad = new File(['not-an-image'], 'bad.png', { type: 'image/png' })
    const OriginalImage = globalThis.Image
    class BrokenImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      decoding = 'async'
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.())
      }
    }
    vi.stubGlobal('Image', BrokenImage)
    await user.upload(broken.container.querySelector('input[type=file]') as HTMLInputElement, bad)
    expect(await broken.findByText(/Could not decode image|Failed/)).toBeInTheDocument()
    broken.unmount()
    vi.stubGlobal('Image', OriginalImage)

    const merge = renderTool('pdf-merge')
    await user.upload(merge.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile())
    merge.unmount()
    const extract = renderTool('pdf-extract')
    await user.upload(extract.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile('pages.pdf'))
    extract.unmount()
    const toImages = renderTool('pdf-to-images')
    await user.upload(toImages.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile('pages.pdf'))
    toImages.unmount()
    const inspect = renderTool('pdf-inspector')
    await user.upload(inspect.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile('pages.pdf'))
    inspect.unmount()
    const viewer = renderTool('pdf-viewer')
    await user.upload(viewer.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile('pages.pdf'))
    viewer.unmount()
    const imagesPdf = renderTool('images-to-pdf')
    await user.upload(imagesPdf.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    imagesPdf.unmount()
    const stamp = renderTool('pdf-watermark')
    fireEvent.change(stamp.container.querySelector('input[type=text]')!, { target: { value: 'DRAFT' } })
    await user.upload(stamp.container.querySelector('input[type=file]') as HTMLInputElement, await pdfFile('pages.pdf'))
    await user.click(within(stamp.container).getByRole('button', { name: 'Stamp' }))
    stamp.unmount()

    const zip = renderTool('zip-extract')
    await user.click(within(zip.container).getByRole('button', { name: 'Download files' }))
    zip.unmount()

    const encrypt = renderTool('encrypt-file')
    fireEvent.change(encrypt.container.querySelector('input[type=password]')!, { target: { value: 'secret' } })
    encrypt.unmount()

    const dup = renderTool('duplicate-files')
    await user.upload(dup.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['a'], 'a.txt'), new File(['b'], 'b.txt')])
    await user.click(within(dup.container).getByRole('button', { name: 'Scan' }))
    expect(await dup.findByText('No duplicates')).toBeInTheDocument()
    dup.unmount()

    const dxf = renderTool('dxf-viewer')
    const drawing = `0
LINE
10
0
20
0
11
0
21
0
0
CIRCLE
10
1
20
1
40
2
0
LWPOLYLINE
10
0
20
1
10
2
20
3
`
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File([drawing], 'plan.dxf', { type: 'application/dxf' }))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/entities/)).toBeInTheDocument()
    dxf.unmount()

    const qr = renderTool('qr-scanner')
    await user.upload(qr.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    await user.click(within(qr.container).getByRole('button', { name: /Scan|Decode|Read/ }))
    qr.unmount()

    const password = renderTool('password-generator')
    const originalGenerate = (await import('../../src/lib/logic')).generatePassword
    vi.spyOn(await import('../../src/lib/logic'), 'generatePassword').mockImplementation(() => {
      throw 'bad'
    })
    await user.click(within(password.container).getByRole('button', { name: 'Generate' }))
    password.unmount()
    void originalGenerate

    const totp = renderTool('totp-generator')
    fireEvent.change(totp.container.querySelector('input')!, { target: { value: '!!!!' } })
    await waitFor(() => expect(totp.container.textContent).toBeTruthy())
    totp.unmount()

    const enc = renderTool('encrypt-text')
    await user.click(within(enc.container).getByRole('button', { name: 'Encrypt' }))
    enc.unmount()
    const dec = renderTool('decrypt-text')
    fireEvent.change(dec.container.querySelector('textarea')!, { target: { value: 'nope' } })
    fireEvent.change(dec.container.querySelector('input[type=password]')!, { target: { value: 'x' } })
    await user.click(within(dec.container).getByRole('button', { name: 'Decrypt' }))
    expect(await dec.findByText(/Could not decrypt/)).toBeInTheDocument()
    dec.unmount()

    const rsa = renderTool('rsa-key')
    await user.click(within(rsa.container).getByRole('button', { name: 'Generate' }))
    expect(await rsa.findByText(/BEGIN PUBLIC KEY/)).toBeInTheDocument()
    rsa.unmount()

    const jwt = renderTool('jwt-generator')
    fireEvent.change(jwt.container.querySelector('textarea')!, { target: { value: '{bad' } })
    fireEvent.change(jwt.container.querySelector('input')!, { target: { value: 'secret' } })
    await user.click(within(jwt.container).getByRole('button', { name: 'Sign' }))
    jwt.unmount()

    const invoice = renderTool('invoice-generator')
    const invoiceInputs = invoice.container.querySelectorAll('input')
    fireEvent.change(invoiceInputs[0], { target: { value: 'Acme' } })
    fireEvent.change(invoiceInputs[1], { target: { value: 'Work' } })
    fireEvent.change(invoiceInputs[2], { target: { value: '3' } })
    fireEvent.change(invoiceInputs[3], { target: { value: '20' } })
    invoice.unmount()

    const metro = renderTool('metronome')
    fireEvent.change(metro.container.querySelector('input')!, { target: { value: '90' } })
    await user.click(within(metro.container).getByRole('button', { name: 'Start' }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    await user.click(within(metro.container).getByRole('button', { name: 'Stop' }))
    metro.unmount()

    const video = renderTool('video-frames')
    await user.click(within(video.container).getByRole('button', { name: 'Capture frame' }))
    video.unmount()

    const cam = renderTool('webcam-photo')
    await user.click(within(cam.container).getByRole('button', { name: 'Capture' }))
    await user.click(within(cam.container).getByRole('button', { name: 'Start camera' }))
    await user.click(within(cam.container).getByRole('button', { name: 'Capture' }))
    cam.unmount()

    const rem = renderTool('px-to-rem')
    const remInputs = rem.container.querySelectorAll('input')
    fireEvent.change(remInputs[0], { target: { value: '32' } })
    fireEvent.change(remInputs[1], { target: { value: '16' } })
    rem.unmount()

    expect(click).toHaveBeenCalled()
  }, 60_000)

  it('covers remaining transform and more-tool branches', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const image = await png()
    const pdf = await pdfFile()

    const regex = renderTool('regex-tester')
    fireEvent.change(regex.container.querySelectorAll('input')[0], { target: { value: '(' } })
    fireEvent.change(regex.container.querySelectorAll('input')[1], { target: { value: 'g' } })
    fireEvent.change(regex.container.querySelector('textarea')!, { target: { value: 'abc' } })
    regex.unmount()

    const studio = renderTool('json-studio')
    fireEvent.change(studio.container.querySelector('textarea')!, { target: { value: '{bad' } })
    await user.click(within(studio.container).getByRole('button', { name: 'YAML' }))
    expect(await studio.findByText(/JSON|Unexpected|Expected/)).toBeInTheDocument()
    studio.unmount()

    const csv = renderTool('csv-studio')
    fireEvent.change(csv.container.querySelector('textarea')!, { target: { value: '"unterminated' } })
    csv.unmount()

    const stats = renderTool('statistics-calculator')
    const statsArea = stats.container.querySelector('textarea')!
    fireEvent.change(statsArea, { target: { value: '1 2 3' } })
    stats.unmount()

    const playground = renderTool('js-playground')
    fireEvent.change(playground.container.querySelector('textarea')!, { target: { value: 'throw "plain"' } })
    await user.click(within(playground.container).getByRole('button', { name: 'Run' }))
    playground.unmount()
    const playgroundErr = renderTool('js-playground')
    fireEvent.change(playgroundErr.container.querySelector('textarea')!, { target: { value: 'throw new Error("boom")' } })
    await user.click(within(playgroundErr.container).getByRole('button', { name: 'Run' }))
    playgroundErr.unmount()

    const utm = renderTool('utm-builder')
    const utmInputs = utm.container.querySelectorAll('input')
    fireEvent.change(utmInputs[0], { target: { value: 'not a url' } })
    fireEvent.change(utmInputs[1], { target: { value: 'src' } })
    fireEvent.change(utmInputs[2], { target: { value: 'med' } })
    fireEvent.change(utmInputs[3], { target: { value: 'camp' } })
    expect(utm.container.textContent).toContain('Invalid URL')
    utm.unmount()

    const avg = renderTool('average-calculator')
    fireEvent.change(avg.container.querySelector('input')!, { target: { value: '9' } })
    avg.unmount()

    const mock = renderTool('browser-mockup')
    await user.upload(mock.container.querySelector('input[type=file]') as HTMLInputElement, image)
    await user.click(within(mock.container).getByRole('button', { name: 'Frame' }))
    mock.unmount()

    const blank = renderTool('pdf-delete-blank')
    await user.upload(blank.container.querySelector('input[type=file]') as HTMLInputElement, pdf)
    await user.click(within(blank.container).getByRole('button', { name: 'Run' }))
    blank.unmount()

    const odd = renderTool('pdf-extract-odd-even')
    fireEvent.change(odd.container.querySelector('select')!, { target: { value: 'even' } })
    odd.unmount()

    const compare = renderTool('pdf-compare')
    await user.click(within(compare.container).getByRole('button', { name: 'Run' }))
    await user.upload(compare.container.querySelector('input[type=file]') as HTMLInputElement, pdf)
    await user.click(within(compare.container).getByRole('button', { name: 'Run' }))
    expect(await compare.findByText(/second PDF|Could not process/)).toBeInTheDocument()
    compare.unmount()

    const videoFx = renderTool('video-compress')
    await user.upload(videoFx.container.querySelector('input[type=file]') as HTMLInputElement, new File(['vid'], 'clip.mp4', { type: 'video/mp4' }))
    await user.click(within(videoFx.container).getByRole('button', { name: 'Export' }))
    videoFx.unmount()

    const thumbs = renderTool('video-thumbnails')
    await user.upload(thumbs.container.querySelector('input[type=file]') as HTMLInputElement, new File(['vid'], 'clip.webm', { type: 'video/webm' }))
    await user.click(within(thumbs.container).getByRole('button', { name: 'Export' }))
    thumbs.unmount()

    const gifMedia = renderTool('gif-maker-media')
    await user.upload(gifMedia.container.querySelector('input[type=file]') as HTMLInputElement, new File(['vid'], 'clip.mp4', { type: 'video/mp4' }))
    await user.click(within(gifMedia.container).getByRole('button', { name: 'Export' }))
    gifMedia.unmount()

    const docx = renderTool('docx-to-pdf')
    await user.click(within(docx.container).getByRole('button', { name: 'Convert text to PDF' }))
    docx.unmount()

    const unlock = renderTool('pdf-unlock')
    fireEvent.change(unlock.container.querySelector('input[type=password]')!, { target: { value: 'secret' } })
    await user.click(within(unlock.container).getByRole('button', { name: 'Unlock' }))
    unlock.unmount()

    const caps = renderTool('small-caps-text')
    fireEvent.change(caps.container.querySelector('textarea')!, { target: { value: 'Ab3' } })
    caps.unmount()

    const octal = renderTool('octal-converter')
    fireEvent.change(octal.container.querySelector('textarea')!, { target: { value: 'Hi' } })
    octal.unmount()

    const curl = renderTool('curl-converter')
    fireEvent.change(curl.container.querySelector('textarea')!, { target: { value: "curl -X POST https://example.com -H 'Accept: json' --data '{\"a\":1}'" } })
    fireEvent.change(curl.container.querySelector('textarea')!, { target: { value: 'curl https://example.com -d hello' } })
    curl.unmount()

    const analyzer = renderTool('csv-analyzer')
    fireEvent.change(analyzer.container.querySelector('textarea')!, { target: { value: '' } })
    analyzer.unmount()

    const picker = renderTool('random-picker')
    fireEvent.change(picker.container.querySelector('textarea')!, { target: { value: '' } })
    await user.click(within(picker.container).getByRole('button', { name: 'Run' }))
    picker.unmount()

    const stamp = renderTool('unix-timestamp')
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: '' } })
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: '1730000000000' } })
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: 'not-a-date' } })
    stamp.unmount()

    const effects = renderTool('image-effects')
    await user.upload(effects.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    effects.unmount()
    const filters = renderTool('image-filters')
    await user.upload(filters.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    filters.unmount()

    const font = renderTool('font-inspector')
    const short = new Uint8Array(20)
    short[4] = 0
    short[5] = 2
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File([short], 'tiny.ttf', { type: 'font/ttf' }))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    font.unmount()

    const folder = renderTool('folder-inspector')
    const folderInput = folder.container.querySelector('input[type=file]') as HTMLInputElement
    const nested = new File(['abc'], 'nested.txt', { type: 'text/plain' })
    Object.defineProperty(nested, 'webkitRelativePath', { value: 'dir/nested.txt' })
    await user.upload(folderInput, nested)
    folder.unmount()

    const bill = renderTool('bill-generator')
    const billInputs = bill.container.querySelectorAll('input')
    fireEvent.change(billInputs[0], { target: { value: 'Buyer' } })
    fireEvent.change(billInputs[1], { target: { value: 'Item' } })
    fireEvent.change(billInputs[2], { target: { value: '4' } })
    fireEvent.change(billInputs[3], { target: { value: '12' } })
    await user.click(within(bill.container).getByRole('button', { name: 'Export PDF' }))
    bill.unmount()

    const caption = renderTool('add-caption')
    fireEvent.change(caption.container.querySelector('input:not([type=file])')!, { target: { value: 'Hello' } })
    caption.unmount()

    const fav = renderTool('text-favicon')
    fireEvent.change(fav.container.querySelector('input')!, { target: { value: 'ZZ' } })
    fav.unmount()

    const viewer = renderTool('image-viewer')
    await user.upload(viewer.container.querySelector('input[type=file]') as HTMLInputElement, await png())
    expect(await viewer.findByAltText('Viewer')).toBeInTheDocument()
    fireEvent.change(viewer.container.querySelector('input[type=file]')!, { target: { files: [] } })
    viewer.unmount()

    const sci = renderTool('scientific-calculator')
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: 'foo()' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    sci.unmount()

    const webcam = renderTool('webcam-recorder')
    await user.click(within(webcam.container).getByRole('button', { name: 'Start' }))
    await user.click(within(webcam.container).getByRole('button', { name: 'Stop' }))
    webcam.unmount()

    const keys = renderTool('key-pair-generator')
    await user.click(within(keys.container).getByRole('button', { name: 'Generate' }))
    expect(await keys.findByText(/BEGIN PUBLIC KEY/)).toBeInTheDocument()
    keys.unmount()

    const gifFrames = renderTool('gif-frames')
    await user.click(within(gifFrames.container).getByRole('button', { name: 'Extract frames' }))
    gifFrames.unmount()

    const meta = renderTool('image-metadata')
    const untyped = new File([await (await png()).arrayBuffer()], 'plain.png', { type: '' })
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, untyped)
    await user.click(within(meta.container).getByRole('button', { name: 'Inspect' }))
    meta.unmount()

    expect(click.mock.calls.length).toBeGreaterThan(0)
  }, 90_000)
})
