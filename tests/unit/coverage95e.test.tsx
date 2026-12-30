import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { mimeForFormat } from '../../src/lib/image'
import { stageFile } from '../../src/lib/storage'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

async function handoff(slug: string, name: string, type: string) {
  await stageFile({ name, type, size: 4, blob: new Blob(['data']), detected: 'unknown' })
  window.history.replaceState({}, '', `/?handoff=1`)
  const view = renderTool(slug)
  await waitFor(() => expect(view.container.textContent).toMatch(new RegExp(`${name}|files selected`)))
  view.unmount()
  window.history.replaceState({}, '', '/')
}

describe('name and mode branches', () => {
  it('accepts staged files by extension or mime and runs remaining modes', async () => {
    const user = userEvent.setup()
    expect(mimeForFormat('webp')).toBe('image/webp')
    await handoff('zip-extract', 'archive.bin', 'application/zip')
    await handoff('grayscale', 'icon.svg', '')
    await handoff('png-to-jpg', 'photo.png', 'image/png')
    await handoff('pdf-compress', 'doc.pdf', '')
    await handoff('audio-trimmer', 'clip.wav', '')
    await handoff('threshold-image', 'photo.bmp', '')
    await handoff('bmp-to-png', 'photo.bmp', '')
    await handoff('pdf-page-counter', 'doc.pdf', '')
    await handoff('audio-speed', 'clip.m4a', '')
    await handoff('images-to-pdf', 'photo.webp', '')
    await handoff('svg-to-png', 'mark.svg', '')

    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(6, 6)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#f8f8f8'
    ctx.fillRect(0, 0, 6, 6)
    ctx.fillStyle = '#101010'
    ctx.fillRect(0, 0, 3, 3)
    const png = () => new File([canvas.toBuffer('image/png')], 'mix.png', { type: 'image/png' })

    for (const [slug, amount] of [['colorize-image', '12'], ['duotone-generator', '4'], ['rounded-corners', '']] as const) {
      const view = renderTool(slug)
      const input = view.container.querySelector('input[type=number]')
      if (input && amount) fireEvent.change(input, { target: { value: amount } })
      await user.upload(view.container.querySelector('input[type=file]') as HTMLInputElement, png())
      const button = slug === 'rounded-corners' ? 'Download PNG' : 'Export'
      if (slug !== 'rounded-corners') await user.click(within(view.container).getByRole('button', { name: button }))
      else await waitFor(() => expect(view.container.querySelector('img[alt="Result"]')).toBeTruthy())
      if (slug !== 'rounded-corners') await waitFor(() => expect(click).toHaveBeenCalled())
      click.mockClear()
      view.unmount()
    }

    const convert = renderTool('image-convert')
    await user.upload(convert.container.querySelector('input[type=file]') as HTMLInputElement, png())
    await user.click(within(convert.container).getByRole('button', { name: /Convert/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    convert.unmount()

    const jpg = renderTool('png-to-jpg')
    await user.upload(jpg.container.querySelector('input[type=file]') as HTMLInputElement, png())
    await user.click(within(jpg.container).getByRole('button', { name: /Convert/ }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    jpg.unmount()

    const hex = renderTool('hex-viewer')
    await user.click(within(hex.container).getByRole('button', { name: 'View' }))
    hex.unmount()

    const zip = renderTool('zip-extract')
    fireEvent.change(zip.container.querySelector('input[type=file]')!, { target: { files: [] } })
    zip.unmount()

    const dup = renderTool('duplicate-files')
    await user.upload(dup.container.querySelector('input[type=file]') as HTMLInputElement, [new File(['same'], 'a.txt'), new File(['same'], 'b.txt')])
    await user.click(within(dup.container).getByRole('button', { name: 'Scan' }))
    expect(await dup.findByText(/a.txt, b.txt/)).toBeInTheDocument()
    dup.unmount()

    const dxf = renderTool('dxf-viewer')
    await user.upload(dxf.container.querySelector('input[type=file]') as HTMLInputElement, new File(['0\nLWPOLYLINE\n10\n0\n20\n0\n10\n4\n20\n0\n10\n4\n20\n3'], 'poly.dxf'))
    await user.click(within(dxf.container).getByRole('button', { name: 'Render' }))
    expect(await dxf.findByText(/1 entities/)).toBeInTheDocument()
    dxf.unmount()

    const stamp = renderTool('unix-timestamp')
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: '1700000000000' } })
    await waitFor(() => expect(stamp.container.textContent).toMatch(/2023/))
    fireEvent.change(stamp.container.querySelector('textarea')!, { target: { value: 'not-a-date' } })
    expect(await stamp.findByText(/Invalid time/)).toBeInTheDocument()
    stamp.unmount()

    for (const slug of ['axios-generator', 'httpie-generator']) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: '   ' } })
      await waitFor(() => expect(view.container.textContent).toContain('https://example.com'))
      view.unmount()
    }

    const social = renderTool('social-image-resizer')
    await user.upload(social.container.querySelector('input[type=file]') as HTMLInputElement, png())
    await user.click(within(social.container).getByRole('button', { name: 'Resize' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    social.unmount()

    const joiner = renderTool('audio-joiner')
    await user.upload(joiner.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(joiner.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(joiner.container.textContent).toMatch(/Hz/))
    joiner.unmount()

    const mono = renderTool('stereo-to-mono')
    await user.upload(mono.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(mono.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    mono.unmount()

    const volume = renderTool('audio-volume')
    await user.upload(volume.container.querySelector('input[type=file]') as HTMLInputElement, new File(['wav'], 'clip.wav', { type: 'audio/wav' }))
    await user.click(within(volume.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    volume.unmount()
    click.mockRestore()
  }, 40_000)
})
