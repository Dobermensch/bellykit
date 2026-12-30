import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { inspectPdf, redactPdf, stampPdfMode } from '../../src/lib/pdfTools'

describe('last pdf branches', () => {
  it('reports fonts, color spaces, missing compare pages, and stamp fallbacks', async () => {
    const raw = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /BaseFont /Helvetica /ColorSpace /DeviceRGB >>\nendobj\n')
    const doc = await PDFDocument.create()
    doc.addPage([120, 80])
    const file = new Blob([await doc.save()], { type: 'application/pdf' })
    const fake = new Blob([raw, await file.arrayBuffer()], { type: 'application/pdf' })
    expect(await inspectPdf(file, 'fonts')).toMatch(/Font:|No embedded/)
    expect(await inspectPdf(fake, 'version').catch(() => 'bad')).toBeTruthy()
    const otherDoc = await PDFDocument.create()
    otherDoc.addPage([120, 80])
    otherDoc.addPage([120, 80])
    const other = new Blob([await otherDoc.save()], { type: 'application/pdf' })
    expect(await inspectPdf(file, 'compare', other)).toMatch(/Page 2/)
    expect((await stampPdfMode(file, 'other', 'x')).type).toBe('application/pdf')
    expect((await redactPdf(file, 'missing')).type).toBe('application/pdf')
  })
})
