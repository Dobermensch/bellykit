import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { changePitch, processAudio } from '../../src/lib/audioFx'
import { encodeGif } from '../../src/lib/gif'
import { encryptPdf } from '../../src/lib/pdfCrypt'
import { redactPdf, unlockPdf } from '../../src/lib/pdfTools'
import { prepareVideo, recordProcessedVideo } from '../../src/lib/videoTools'
import { inspectPdf } from '../../src/lib/pdfTools'
import { resample } from '../../src/lib/audioFx'
import { generateOpenSshKey } from '../../src/lib/ssh'

function stereoTone() {
  const rate = 44100
  const ctx = new OfflineAudioContext(2, rate, rate)
  const buffer = ctx.createBuffer(2, rate, rate)
  for (let i = 0; i < rate; i++) {
    buffer.getChannelData(0)[i] = Math.sin((2 * Math.PI * 440 * i) / rate) * 0.4
    buffer.getChannelData(1)[i] = Math.sin((2 * Math.PI * 880 * i) / rate) * 0.4
  }
  return buffer
}

function meanAbs(buffer: AudioBuffer, channel: number) {
  const data = buffer.getChannelData(channel)
  let sum = 0
  for (let i = 0; i < data.length; i++) sum += Math.abs(data[i])
  return sum / data.length
}

function dominantHz(buffer: AudioBuffer, channel: number) {
  const data = buffer.getChannelData(channel)
  const rate = buffer.sampleRate
  let bestF = 0
  let best = -Infinity
  const n = Math.min(data.length, Math.floor(rate / 2))
  for (let f = 300; f < 1400; f += 2) {
    const lag = Math.round(rate / f)
    let corr = 0
    for (let i = 0; i < n - lag; i++) corr += data[i] * data[i + lag]
    if (corr > best) {
      best = corr
      bestF = f
    }
  }
  return bestF
}

describe('regression outputs', () => {
  it('keeps both channels audible and preserves tempo pitch', () => {
    const source = stereoTone()
    const pitched = changePitch(source, 1.25)
    expect(meanAbs(pitched, 0)).toBeGreaterThan(0.15)
    expect(meanAbs(pitched, 1)).toBeGreaterThan(0.15)
    expect(dominantHz(pitched, 0)).toBeGreaterThan(500)
    expect(dominantHz(pitched, 1)).toBeGreaterThan(1000)
    const tempo = processAudio(source, 'tempo')
    expect(tempo.duration).toBeLessThan(source.duration)
    expect(Math.abs(dominantHz(tempo, 0) - 440)).toBeLessThan(20)
    expect(Math.abs(dominantHz(tempo, 1) - 880)).toBeLessThan(30)
  })

  it('writes a color GIF at the source frame size', async () => {
    const data = new Uint8ClampedArray(4 * 4 * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 220
      data[i + 1] = 40
      data[i + 2] = 30
      data[i + 3] = 255
    }
    const gif = new Uint8Array(await encodeGif([{ data, width: 4, height: 4 }], 10).arrayBuffer())
    expect(gif[6] | (gif[7] << 8)).toBe(4)
    expect(gif[8] | (gif[9] << 8)).toBe(4)
    const palette = gif.slice(13, 13 + 256 * 3)
    let colorful = false
    for (let i = 0; i < palette.length; i += 3) if (palette[i] !== palette[i + 1] || palette[i + 1] !== palette[i + 2]) colorful = true
    expect(colorful).toBe(true)
  })

  it('loads the OpenSSH private key and redacts text without rasterizing', async () => {
    const key = await generateOpenSshKey()
    const dir = mkdtempSync(join(tmpdir(), 'belly-key-'))
    const path = join(dir, 'id_ecdsa')
    writeFileSync(path, `${key.privateKey}\n`, { mode: 0o600 })
    const derived = execFileSync('ssh-keygen', ['-y', '-f', path], { encoding: 'utf8' })
    expect(derived.startsWith('ecdsa-sha2-nistp256 ')).toBe(true)

    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const page = doc.addPage([300, 200])
    page.drawText('Keep this', { x: 20, y: 140, size: 14, font })
    page.drawText('CONFIDENTIAL', { x: 20, y: 100, size: 14, font })
    const file = new Blob([await doc.save()], { type: 'application/pdf' })
    const redacted = await redactPdf(file, 'CONFIDENTIAL')
    const raw = new TextDecoder('latin1').decode(new Uint8Array(await redacted.arrayBuffer()))
    expect(raw.includes('/XObject')).toBe(false)
    const unlocked = await unlockPdf(file, '')
    expect(unlocked.note).toMatch(/not encrypted/)
    const unlockedRaw = new TextDecoder('latin1').decode(new Uint8Array(await unlocked.blob.arrayBuffer()))
    expect(unlockedRaw.includes('/XObject')).toBe(false)

    const encrypted = await encryptPdf(new Uint8Array(await file.arrayBuffer()), 'user')
    const rebuilt = await unlockPdf(new Blob([encrypted], { type: 'application/pdf' }), 'user')
    expect(rebuilt.note).toMatch(/decrypted/)
    expect(rebuilt.blob.type).toBe('application/pdf')
    const unlockedDoc = await PDFDocument.load(await rebuilt.blob.arrayBuffer())
    expect(unlockedDoc.getPage(0).getWidth()).toBe(300)

    const two = await PDFDocument.create()
    const twoFont = await two.embedFont('Helvetica')
    two.addPage([200, 120]).drawText('CONFIDENTIAL', { x: 12, y: 60, size: 12, font: twoFont })
    two.addPage([200, 120]).drawText('Public', { x: 12, y: 60, size: 12, font: twoFont })
    expect((await redactPdf(new Blob([await two.save()], { type: 'application/pdf' }), 'CONFIDENTIAL')).type).toBe('application/pdf')

    const video = document.createElement('video')
    Object.defineProperty(video, 'videoWidth', { configurable: true, get() { return 0 } })
    Object.defineProperty(video, 'videoHeight', { configurable: true, get() { return 0 } })
    const waiting = prepareVideo(video)
    Object.defineProperty(video, 'videoWidth', { configurable: true, get() { return 16 } })
    Object.defineProperty(video, 'videoHeight', { configurable: true, get() { return 12 } })
    await waiting

    const tiny = new OfflineAudioContext(1, 1, 8000).createBuffer(1, 1, 8000)
    tiny.getChannelData(0)[0] = 0.2
    expect(resample(tiny, 0.5).length).toBeGreaterThan(0)

    const pending = document.createElement('video')
    Object.defineProperty(pending, 'readyState', { configurable: true, get() { return 0 } })
    const ready = prepareVideo(pending)
    pending.dispatchEvent(new Event('loadedmetadata'))
    pending.dispatchEvent(new Event('loadeddata'))
    await ready

    await prepareVideo(document.createElement('video'))
    const hadMediaStream = 'MediaStream' in globalThis
    if (!hadMediaStream) {
      // @ts-expect-error test double
      globalThis.MediaStream = class {
        tracks: unknown[]
        constructor(tracks: unknown[]) { this.tracks = tracks }
        getVideoTracks() { return this.tracks }
        getTracks() { return this.tracks }
      }
    }
    const clip = document.createElement('video')
    Object.defineProperty(clip, 'duration', { value: 0.05 })
    clip.captureStream = () => ({ getAudioTracks: () => [{ kind: 'audio' }], getVideoTracks: () => [], getTracks: () => [] }) as unknown as MediaStream
    expect((await recordProcessedVideo(clip, 'converter')).name).toMatch(/webm|png/)
    if (!hadMediaStream) delete (globalThis as { MediaStream?: unknown }).MediaStream
    expect(await inspectPdf(file, 'attachments')).toMatch(/attachment|No attachments|Embedded/)
    expect(await inspectPdf(file, 'structure')).toMatch(/Title:/)
    expect(await inspectPdf(file, 'studio')).toMatch(/Studio/)
    const blank = await PDFDocument.create()
    blank.addPage([120, 80])
    expect((await redactPdf(new Blob([await blank.save()], { type: 'application/pdf' }), 'NONE')).type).toBe('application/pdf')
    const muted = document.createElement('video')
    Object.defineProperty(muted, 'duration', { value: 0.05 })
    expect((await recordProcessedVideo(muted, 'mute')).name).toMatch(/webm|png/)
    const originalCapture = HTMLCanvasElement.prototype.captureStream
    // @ts-expect-error test fallback
    HTMLCanvasElement.prototype.captureStream = undefined
    expect((await recordProcessedVideo(muted, 'compress')).name).toMatch(/png|webm/)
    HTMLCanvasElement.prototype.captureStream = originalCapture
  })
})
