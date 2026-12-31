import { render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { redactPdf } from '../../src/lib/pdfTools'
import { slidesToPdf } from '../../src/lib/pdf'

describe('more remaining branches', () => {
  it('covers jpeg metadata, credit notes, redaction, and long slides', async () => {
    const user = userEvent.setup()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(12, 8)
    canvas.getContext('2d').fillRect(0, 0, 12, 8)
    const Meta = TOOL_COMPONENTS['remove-metadata']
    const meta = render(<Meta />)
    await user.upload(meta.container.querySelector('input[type=file]') as HTMLInputElement, new File([canvas.toBuffer('image/jpeg')], 'photo.jpg', { type: 'image/jpeg' }))
    await user.click(within(meta.container).getByRole('button', { name: 'Remove metadata' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    meta.unmount()

    const Credit = TOOL_COMPONENTS['credit-note']
    const credit = render(<Credit />)
    await user.click(within(credit.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    credit.unmount()

    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const page = doc.addPage([300, 200])
    page.drawText('CONFIDENTIAL report', { x: 20, y: 120, size: 14, font })
    const redacted = await redactPdf(new Blob([await doc.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')
    expect(redacted.type).toBe('application/pdf')
    const kept = await redactPdf(new Blob([await doc.save()], { type: 'application/pdf' }), 'missing-phrase')
    expect(kept.type).toBe('application/pdf')
    const slides = await PDFDocument.load(await (await slidesToPdf([`${'word '.repeat(30)}`])).arrayBuffer())
    expect(slides.getPageCount()).toBe(1)
    click.mockRestore()
  })
})
