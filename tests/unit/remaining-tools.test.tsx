import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

describe('remaining tool behavior', () => {
  it('keeps curl json bodies and exports distinct image and document tools', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const Curl = TOOL_COMPONENTS['curl-converter']
    const curl = render(<Curl />)
    fireEvent.change(curl.container.querySelector('textarea')!, { target: { value: `curl -X POST https://example.test -H 'Content-Type: application/json' -d '{"name":"kit"}'` } })
    await waitFor(() => expect(curl.container.textContent).toContain('{"name":"kit"}'))
    curl.unmount()

    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(20, 12)
    canvas.getContext('2d').fillRect(0, 0, 20, 12)
    const png = () => new File([canvas.toBuffer('image/png')], 'a.png', { type: 'image/png' })

    const Split = TOOL_COMPONENTS['image-split']
    const split = render(<Split />)
    await user.upload(split.container.querySelector('input[type=file]') as HTMLInputElement, [png(), png()])
    await user.click(within(split.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    split.unmount()

    const Batch = TOOL_COMPONENTS['batch-images']
    const batch = render(<Batch />)
    await user.upload(batch.container.querySelector('input[type=file]') as HTMLInputElement, [png(), png()])
    await user.click(within(batch.container).getByRole('button', { name: 'Process' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    batch.unmount()

    const Fav = TOOL_COMPONENTS['text-favicon']
    const fav = render(<Fav />)
    await user.click(within(fav.container).getByRole('button', { name: 'Export favicon' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    fav.unmount()

    const Bill = TOOL_COMPONENTS['bill-generator']
    const bill = render(<Bill />)
    expect(bill.container.textContent).toContain('Bill')
    await user.click(within(bill.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    bill.unmount()

    const Ssh = TOOL_COMPONENTS['ssh-key-generator']
    const ssh = render(<Ssh />)
    await user.click(within(ssh.container).getByRole('button', { name: 'Generate' }))
    await waitFor(() => expect(ssh.container.textContent).toContain('ecdsa-sha2-nistp256'))
    ssh.unmount()

    const Html = TOOL_COMPONENTS['html-to-pdf']
    const html = render(<Html />)
    fireEvent.change(html.container.querySelector('textarea')!, { target: { value: '<h1>Hello Title</h1><p>Body</p>' } })
    await user.click(within(html.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    html.unmount()
    click.mockRestore()
  })
})
