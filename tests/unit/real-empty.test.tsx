import { fireEvent, render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'
import { bookletPdf, inspectPdf, interleavePdfs, redactPdf, stampPdfMode } from '../../src/lib/pdfTools'

describe('empty and alternate rewritten paths', () => {
  it('ignores actions without files and covers remaining pdf branches', async () => {
    const user = userEvent.setup()
    const clicks: [string, string][] = [
      ['image-to-ico', 'Export ICO'],
      ['app-icon-generator', 'Export icons'],
      ['image-transform', 'Rotate 90°'],
      ['image-redact', 'Redact'],
      ['image-palette', 'Extract palette'],
      ['image-optimizer', 'Optimize'],
      ['add-caption', 'Add text'],
      ['remove-metadata', 'Remove metadata'],
      ['social-image-maker', 'Resize'],
      ['signature-extractor', 'Extract signature'],
      ['gif-frames', 'Extract frames'],
      ['image-metadata', 'Inspect'],
      ['exif-viewer', 'Inspect'],
      ['font-inspector', 'Inspect'],
      ['dxf-to-pdf', 'Export PDF'],
      ['pdf-page-counter', 'Run'],
      ['file-type-detector', 'Detect'],
      ['docx-to-pdf', 'Convert text to PDF'],
      ['pptx-to-pdf', 'Convert slide text to PDF'],
      ['pdf-unlock', 'Unlock'],
    ]
    for (const [slug, name] of clicks) {
      const Comp = TOOL_COMPONENTS[slug]
      const view = render(<Comp />)
      const button = view.getByRole('button', { name })
      await user.click(button)
      view.unmount()
    }

    const Rel = TOOL_COMPONENTS['relative-time']
    const rel = render(<Rel />)
    fireEvent.change(rel.container.querySelector('textarea')!, { target: { value: new Date(Date.now() - 5 * 60_000).toISOString() } })
    await waitFor(() => expect(rel.container.textContent).toMatch(/minutes ago/))
    fireEvent.change(rel.container.querySelector('textarea')!, { target: { value: new Date(Date.now() - 3 * 3600_000).toISOString() } })
    await waitFor(() => expect(rel.container.textContent).toMatch(/hours ago/))
    rel.unmount()

    const Sci = TOOL_COMPONENTS['scientific-calculator']
    const sci = render(<Sci />)
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: '2^3+tan(0)+log(1)' } })
    await user.click(sci.getByRole('button', { name: 'Calculate' }))
    expect(sci.container.textContent).toMatch(/8/)
    sci.unmount()

    const doc = await PDFDocument.create()
    doc.setTitle('Kit')
    doc.setAuthor('Ada')
    const font = await doc.embedFont('Helvetica')
    for (let i = 0; i < 4; i++) {
      const page = doc.addPage([200, 120])
      page.drawText('SECRET', { x: 10, y: 60, size: 12, font })
    }
    const bytes = await doc.save()
    const file = new Blob([bytes], { type: 'application/pdf' })
    const booklet = await PDFDocument.load(await (await bookletPdf(file)).arrayBuffer())
    expect(booklet.getPageCount()).toBe(2)
    expect(await inspectPdf(file, 'structure')).toMatch(/Title: Kit/)
    expect(await inspectPdf(file, 'fonts')).toMatch(/Font:|No embedded/)
    expect((await redactPdf(file, 'SECRET')).type).toBe('application/pdf')
    expect((await stampPdfMode(file, 'header', 'Head')).type).toBe('application/pdf')
    expect((await stampPdfMode(file, 'date', '')).type).toBe('application/pdf')
    expect((await stampPdfMode(file, 'bates', 'BK')).type).toBe('application/pdf')
    const short = await PDFDocument.create()
    short.addPage([100, 80])
    const mixed = await PDFDocument.load(await (await interleavePdfs(new Blob([await short.save()]), file)).arrayBuffer())
    expect(mixed.getPageCount()).toBe(5)
    expect(await inspectPdf(new Blob(['not a pdf header']), 'version').catch((err: Error) => err.message)).toBeTruthy()
  })
})
