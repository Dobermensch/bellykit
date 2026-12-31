import { describe, expect, it } from 'vitest'
import { changePitch, processAudio, removeSilence, timeStretch } from '../../src/lib/audioFx'
import { encodeGif } from '../../src/lib/gif'
import { pdfTextToXlsx } from '../../src/lib/pdfTools'
import { htmlToPdf, slidesToPdf } from '../../src/lib/pdf'
import { generateOpenSshKey } from '../../src/lib/ssh'
import { pngToIco } from '../../src/lib/imageTools'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'

function tone(seconds = 1, freq = 440, rate = 8000) {
  const length = Math.floor(seconds * rate)
  const ctx = new OfflineAudioContext(1, length, rate)
  const buffer = ctx.createBuffer(1, length, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.sin((2 * Math.PI * freq * i) / rate) * 0.4
  return buffer
}

function crossings(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0)
  let count = 0
  for (let i = 1; i < data.length; i++) if (data[i - 1] <= 0 && data[i] > 0) count++
  return count
}

describe('remaining defect outputs', () => {
  it('changes pitch, keeps tempo pitch, and leaves a clip without silence intact', () => {
    const source = tone(1, 440)
    const pitched = changePitch(source, 1.25)
    expect(pitched.length).toBe(source.length)
    expect(crossings(pitched)).toBeGreaterThan(crossings(source) * 1.1)
    const tempo = processAudio(source, 'tempo')
    expect(tempo.length).toBeLessThan(source.length)
    expect(crossings(tempo) / tempo.length).toBeCloseTo(crossings(source) / source.length, 1)
    const kept = removeSilence(source)
    expect(kept.length).toBe(source.length)
    const silent = tone(1, 440)
    silent.getChannelData(0).fill(0)
    expect(removeSilence(silent).length).toBe(1)
    expect(timeStretch(source, 0.5).length).toBeLessThan(source.length)
  })

  it('writes a decodable gif header, xlsx, html pdf, slide pages, openssh key, and ico', async () => {
    const frame = { data: new Uint8ClampedArray(8 * 8 * 4).fill(180), width: 8, height: 8 }
    const gif = new Uint8Array(await encodeGif([frame, frame], 10).arrayBuffer())
    expect(String.fromCharCode(...gif.slice(0, 6))).toBe('GIF89a')
    expect(gif.at(-1)).toBe(0x3b)

    const xlsx = await pdfTextToXlsx(['Hello world'])
    const zip = await JSZip.loadAsync(await xlsx.arrayBuffer())
    expect(await zip.file('xl/workbook.xml')!.async('string')).toContain('PDF')
    expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('Hello world')

    const html = await PDFDocument.load(await (await htmlToPdf('<h1>Hello Title</h1><p>Body text</p>')).arrayBuffer())
    expect(html.getPageCount()).toBe(1)
    const slides = await PDFDocument.load(await (await slidesToPdf(['First slide', 'Second slide'])).arrayBuffer())
    expect(slides.getPageCount()).toBe(2)

    const key = await generateOpenSshKey()
    expect(key.publicKey.startsWith('ecdsa-sha2-nistp256 ')).toBe(true)
    expect(key.privateKey).toContain('BEGIN OPENSSH PRIVATE KEY')

    const ico = new Uint8Array(await pngToIco(new Uint8Array([1, 2, 3]).buffer, 64, 64).arrayBuffer())
    expect(ico[2]).toBe(1)
    expect(ico[6]).toBe(64)
  })
})
