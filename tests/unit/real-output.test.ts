import { describe, expect, it } from 'vitest'
import { changePitch, mixToMono, normalizePeak, processAudio, removeSilence, resample } from '../../src/lib/audioFx'
import { encodeWav } from '../../src/lib/audio'
import { bookletPdf, cropPdf, inspectPdf, interleavePdfs, nUpPdf, pdfTextToCsv, stampPdfMode } from '../../src/lib/pdfTools'
import { pngToIco } from '../../src/lib/imageTools'
import { gifFrameCount } from '../../src/lib/gifFrames'
import { PDFDocument } from 'pdf-lib'

function stereo() {
  const ctx = new OfflineAudioContext(2, 800, 8000)
  const buffer = ctx.createBuffer(2, 800, 8000)
  buffer.getChannelData(0).fill(0.2)
  buffer.getChannelData(1).fill(0.1)
  return buffer
}

describe('real tool outputs', () => {
  it('changes audio channel count, peak, duration, and silence', () => {
    const source = stereo()
    const mono = mixToMono(source)
    expect(mono.numberOfChannels).toBe(1)
    expect(mono.getChannelData(0)[10]).toBeCloseTo(0.15)
    const normalized = normalizePeak(source)
    let peak = 0
    for (let ch = 0; ch < normalized.numberOfChannels; ch++) {
      for (const sample of normalized.getChannelData(ch)) peak = Math.max(peak, Math.abs(sample))
    }
    expect(peak).toBeCloseTo(0.95, 2)
    expect(resample(source, 1.25).length).toBeLessThan(source.length)
    expect(changePitch(source, 1.25).length).toBe(source.length)
    expect(processAudio(source, 'speed').length).not.toBe(processAudio(source, 'tempo').length)
    const quiet = stereo()
    quiet.getChannelData(0).fill(0)
    quiet.getChannelData(1).fill(0)
    expect(removeSilence(quiet).length).toBe(quiet.length)
    const wav = encodeWav(mono)
    expect(wav.type).toBe('audio/wav')
  })

  it('writes PDF page geometry, interleaving, and inspection text', async () => {
    const make = async (label: string, pages: number) => {
      const doc = await PDFDocument.create()
      const font = await doc.embedFont('Helvetica')
      for (let i = 0; i < pages; i++) {
        const page = doc.addPage([400, 300])
        page.drawText(`${label}${i + 1}`, { x: 24, y: 240, size: 18, font })
      }
      return new Blob([await doc.save()], { type: 'application/pdf' })
    }
    const first = await make('A', 3)
    const second = await make('B', 2)
    expect(await inspectPdf(first, 'counter')).toBe('Pages: 3')
    expect(await inspectPdf(first, 'dimensions')).toContain('400.0 × 300.0')
    expect(await inspectPdf(first, 'version')).toMatch(/PDF version: 1\./)
    expect(await inspectPdf(first, 'fonts')).toMatch(/Font:|No embedded/)
    expect(await inspectPdf(first, 'compare', second)).toContain('Right pages: 2')
    const cropped = await PDFDocument.load(await (await cropPdf(first)).arrayBuffer())
    expect(cropped.getPage(0).getCropBox().width).toBeLessThan(400)
    const nup = await PDFDocument.load(await (await nUpPdf(first)).arrayBuffer())
    expect(nup.getPageCount()).toBe(2)
    expect(nup.getPage(0).getSize().width).toBe(842)
    const booklet = await PDFDocument.load(await (await bookletPdf(first)).arrayBuffer())
    expect(booklet.getPage(0).getSize().width).toBe(842)
    const mixed = await PDFDocument.load(await (await interleavePdfs(first, second)).arrayBuffer())
    expect(mixed.getPageCount()).toBe(5)
    const signed = await PDFDocument.load(await (await stampPdfMode(first, 'sign', 'Ada')).arrayBuffer())
    expect(signed.getPageCount()).toBe(3)
    expect(pdfTextToCsv(['Hello world'])).toContain('"Hello world"')
  })

  it('writes an ICO header and counts GIF frames', () => {
    const ico = pngToIco(new Uint8Array([1, 2, 3, 4]).buffer, 32, 32)
    expect(ico.type).toBe('image/x-icon')
    expect(gifFrameCount(Uint8Array.from([0x2c, 0x00, 0x2c]))).toBe(2)
  })
})
