import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

describe('last ui branches', () => {
  it('covers border, even pages, joiner, and timestamp branches', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(10, 8)
    canvas.getContext('2d').fillRect(0, 0, 10, 8)
    const png = new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' })

    const Border = TOOL_COMPONENTS['image-border']
    const border = render(<Border />)
    await user.upload(border.container.querySelector('input[type=file]') as HTMLInputElement, png)
    await user.click(within(border.container).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    border.unmount()

    const Viewer = TOOL_COMPONENTS['image-viewer']
    const viewer = render(<Viewer />)
    await user.upload(viewer.container.querySelector('input[type=file]') as HTMLInputElement, png)
    expect(await viewer.findByAltText('Viewer')).toBeInTheDocument()
    viewer.unmount()

    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    doc.addPage([100, 80])
    doc.addPage([100, 80])
    const pdf = new File([await doc.save()], 'pages.pdf', { type: 'application/pdf' })
    const Even = TOOL_COMPONENTS['pdf-extract-odd-even']
    const even = render(<Even />)
    await user.upload(even.container.querySelector('input[type=file]') as HTMLInputElement, pdf)
    fireEvent.change(even.container.querySelector('select')!, { target: { value: 'even' } })
    await user.click(within(even.container).getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    even.unmount()

    const Joiner = TOOL_COMPONENTS['audio-joiner']
    const joiner = render(<Joiner />)
    await user.upload(joiner.container.querySelectorAll('input[type=file]')[0] as HTMLInputElement, new File(['wav'], 'a.wav', { type: 'audio/wav' }))
    await user.click(within(joiner.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(joiner.container.textContent).toMatch(/ch/))
    joiner.unmount()

    const Video = TOOL_COMPONENTS['video-compress']
    const video = render(<Video />)
    await user.click(within(video.container).getByRole('button', { name: 'Export' }))
    video.unmount()

    const Time = TOOL_COMPONENTS['relative-time']
    const time = render(<Time />)
    fireEvent.change(time.container.querySelector('textarea')!, { target: { value: '   ' } })
    await waitFor(() => expect(time.container.textContent).toMatch(/just now|seconds|minutes/))
    fireEvent.change(time.container.querySelector('textarea')!, { target: { value: '1700000000' } })
    await waitFor(() => expect(time.container.textContent).toMatch(/ago/))
    fireEvent.change(time.container.querySelector('textarea')!, { target: { value: '1700000000000' } })
    await waitFor(() => expect(time.container.textContent).toMatch(/ago/))
    time.unmount()

    const Sci = TOOL_COMPONENTS['scientific-calculator']
    const sci = render(<Sci />)
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: '1;alert(1)' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    expect(await sci.findByText(/Unsupported/)).toBeInTheDocument()
    sci.unmount()

    const Font = TOOL_COMPONENTS['font-inspector']
    const font = render(<Font />)
    await user.upload(font.container.querySelector('input[type=file]') as HTMLInputElement, new File(['tiny'], 'bad.ttf'))
    await user.click(within(font.container).getByRole('button', { name: 'Inspect' }))
    expect(await font.findByText(/Invalid font data/)).toBeInTheDocument()
    font.unmount()
    click.mockRestore()
  })
})
