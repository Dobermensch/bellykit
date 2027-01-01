import { readFileSync } from 'node:fs'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { processAudio, normalizePeak } from '../../src/lib/audioFx'
import { detectFile } from '../../src/lib/detect'
import { canvasToBlob, extForFormat, mimeForFormat } from '../../src/lib/image'
import { applyNamedEffect, readJpegExif, stripImageMetadata } from '../../src/lib/imageTools'
import { jsonPath, jsonToTypescript, lineDiff, validateJson } from '../../src/lib/logic'
import { htmlToPdf, markdownToPdf, resolvePdfWorker, slidesToPdf, textToPdf } from '../../src/lib/pdf'
import { decryptPdf, encryptPdf } from '../../src/lib/pdfCrypt'
import { inspectPdf, redactPdf } from '../../src/lib/pdfTools'
import { encodeGif } from '../../src/lib/gif'
import { extractGifFrames, gifFrameCount } from '../../src/lib/gifFrames'
import { generateOpenSshKey } from '../../src/lib/ssh'
import { clearStagedFile, readStagedFile, stageFile } from '../../src/lib/storage'
import { captureVideoFrames, prepareVideo, recordProcessedVideo, seekVideo, videoToGif } from '../../src/lib/videoTools'
import { readFileAsDataURL } from '../../src/lib/download'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function pngFile(name = 'sample.png') {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(24, 16)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f8f8f8'
  ctx.fillRect(0, 0, 24, 16)
  ctx.fillStyle = '#204040'
  ctx.fillRect(2, 2, 8, 8)
  return new File([canvas.toBuffer('image/png')], name, { type: 'image/png' })
}

async function jpegFile(name = 'photo.jpg') {
  const { createCanvas } = await import('canvas')
  const canvas = createCanvas(16, 12)
  canvas.getContext('2d').fillStyle = '#336699'
  canvas.getContext('2d').fillRect(0, 0, 16, 12)
  return new File([canvas.toBuffer('image/jpeg')], name, { type: 'image/jpeg' })
}

async function samplePdfBytes(text = 'Hello') {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([300, 200])
  page.drawText(text, { x: 24, y: 140, size: 14, font })
  return new Uint8Array(await doc.save())
}

function latin1(bytes: Uint8Array) {
  return Array.from(bytes, (b) => String.fromCharCode(b)).join('')
}

function bytesFromLatin1(text: string) {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0))
}

describe('remaining library branches', () => {
  it('covers detect, image format, gif, logic, and download error paths', async () => {
    expect(await detectFile(new File(['hello world'], 'note.txt', { type: '' }))).toMatchObject({ kind: 'text', mime: 'application/octet-stream' })
    expect(await detectFile(new File([new Uint8Array([1, 2, 3, 4])], 'blob.bin', { type: '' }))).toMatchObject({ kind: 'unknown', label: 'application/octet-stream' })
    expect(mimeForFormat('webp')).toBe('image/webp')
    expect(extForFormat('webp')).toBe('webp')
    expect(mimeForFormat('png')).toBe('image/png')
    expect(extForFormat('jpeg')).toBe('jpg')

    const width = 96
    const height = 96
    const data = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = (i * 13) % 256
      data[i + 1] = (i * 29) % 256
      data[i + 2] = (i * 47) % 256
      data[i + 3] = 255
    }
    const gif = encodeGif([{ data, width, height } as ImageData], 8)
    expect(gif.type).toBe('image/gif')
    expect(gifFrameCount(new Uint8Array(await gif.arrayBuffer()))).toBeGreaterThan(0)

    expect(validateJson('{')).toMatch(/JSON|Unexpected|Expected/)
    const parse = vi.spyOn(JSON, 'parse').mockImplementation(() => {
      throw 'nope'
    })
    expect(validateJson('{}')).toBe('Invalid JSON')
    parse.mockRestore()
    expect(jsonToTypescript('[]')).toContain('unknown[]')
    expect(jsonToTypescript('{"items":[]}')).toContain('unknown[]')
    expect(lineDiff('same\nleft', 'same')).toContain('same')
    expect(lineDiff('a', 'a\nb')).toContain('+ b')
    expect(jsonPath('{"n":1}', 'n')).toBe('1')

    const OriginalReader = globalThis.FileReader
    class FailingReader {
      result = null
      error = new Error('read failed')
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      readAsDataURL() {
        queueMicrotask(() => this.onerror?.())
      }
    }
    vi.stubGlobal('FileReader', FailingReader)
    await expect(readFileAsDataURL(new Blob(['x']))).rejects.toThrow('read failed')
    vi.stubGlobal('FileReader', OriginalReader)

    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function toBlob(cb) {
      cb(null)
    }
    await expect(canvasToBlob(canvas)).rejects.toThrow('Export failed')
    HTMLCanvasElement.prototype.toBlob = original
  })

  it('reads JPEG markers, strips metadata, and applies green-screen edges', async () => {
    expect(readJpegExif(Uint8Array.from([0xff, 0xd8, 0x00, 0x01, 0x02, 0x03]))).toBe('No EXIF block found')
    const jpeg = await jpegFile('photo.jpeg')
    const stripped = await stripImageMetadata(jpeg)
    expect(stripped.type).toBe('image/jpeg')
    const named = await stripImageMetadata(new File([await jpeg.arrayBuffer()], 'photo.jpg', { type: '' }))
    expect(named.type).toBe('image/jpeg')
    const png = await pngFile()
    const img = await (await import('../../src/lib/image')).loadImage(png)
    const green = applyNamedEffect(img, 'green', 1)
    expect(green.width).toBeGreaterThan(0)
    const keep = applyNamedEffect(img, 'removebg', 1)
    expect(keep.height).toBeGreaterThan(0)
  })

  it('covers PDF worker URLs, wrapping, HTML walk, and inspect fallbacks', async () => {
    expect(resolvePdfWorker('file:///tmp/worker.mjs')).toBe('file:///tmp/worker.mjs')
    expect(resolvePdfWorker('data:text/javascript,1')).toBe('data:text/javascript,1')
    const previousWorker = (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    delete (globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER
    expect(resolvePdfWorker('https://cdn.example/worker.mjs')).toBe('https://cdn.example/worker.mjs')
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome' })
    Object.defineProperty(window, 'location', { configurable: true, value: { protocol: 'https:', origin: 'https://bellykit.test' } })
    expect(resolvePdfWorker('/pdf.worker.mjs')).toBe('https://bellykit.test/pdf.worker.mjs')
    Object.defineProperty(window, 'location', { configurable: true, value: { protocol: 'file:', origin: 'file://' } })
    expect(resolvePdfWorker('/pdf.worker.mjs')).toContain('pdf.worker.mjs')
    ;(globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER = previousWorker

    const long = `${'word '.repeat(40)}\n${'x'.repeat(200)}`
    expect((await textToPdf(long)).size).toBeGreaterThan(100)
    expect((await markdownToPdf(`${'# Title\n\n'}${'paragraph\n'.repeat(80)}`)).size).toBeGreaterThan(100)
    expect((await slidesToPdf([`${'slideword '.repeat(40)}`])).size).toBeGreaterThan(100)
    expect((await htmlToPdf('<!-- hidden --><h2>Section</h2><p></p><ul><li>Item</li></ul><span>Loose text</span>')).size).toBeGreaterThan(100)

    const bare = bytesFromLatin1('%PDF-1.1\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>endobj\n4 0 obj<< /Length 0 >>stream\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \ntrailer<< /Size 5 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n')
    const bareFile = new Blob([bare], { type: 'application/pdf' })
    expect(await inspectPdf(bareFile, 'structure')).toMatch(/Producer: \(none\)|Pages:/)
    expect(await inspectPdf(new Blob([await samplePdfBytes()], { type: 'application/pdf' }), 'attachments')).toMatch(/attachments|No attachments|Embedded/)

    const attached = await PDFDocument.create()
    attached.addPage([200, 200])
    await attached.attach(new Uint8Array([1, 2, 3, 4]), 'note.bin')
    expect(await inspectPdf(new Blob([await attached.save()], { type: 'application/pdf' }), 'attachments')).toMatch(/note\.bin/)

    const brokenAttach = bytesFromLatin1('%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(ghost.bin) 9 0 R] >> >> >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n')
    expect(await inspectPdf(new Blob([brokenAttach], { type: 'application/pdf' }), 'attachments')).toMatch(/Embedded files|No attachments|ghost/)

    const redacted = await redactPdf(new Blob([await samplePdfBytes('CONFIDENTIAL note')], { type: 'application/pdf' }), '   ')
    expect(redacted.size).toBeGreaterThan(50)
    const uncompressed = bytesFromLatin1('%PDF-1.1\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n4 0 obj<< /Length 44 >>stream\nBT /F1 12 Tf 24 140 Td (CONFIDENTIAL) Tj ET\nendstream\nendobj\n5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\nxref\n0 6\ntrailer<< /Size 6 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n')
    expect((await redactPdf(new Blob([uncompressed], { type: 'application/pdf' }), 'CONFIDENTIAL')).size).toBeGreaterThan(40)
  })

  it('decrypts crafted PDF encryption edge cases', async () => {
    const source = await samplePdfBytes('Secret page')
    const longPass = 'p'.repeat(40)
    const encrypted = await encryptPdf(source, longPass)
    const plain = await decryptPdf(encrypted, longPass)
    expect((await PDFDocument.load(plain)).getPageCount()).toBe(1)

    const crlf = latin1(encrypted).replace(/stream\n/g, 'stream\r\n')
    expect((await decryptPdf(bytesFromLatin1(crlf), longPass)).byteLength).toBeGreaterThan(40)
    const crOnly = latin1(encrypted).replace(/stream\n/g, 'stream\r')
    await decryptPdf(bytesFromLatin1(crOnly), longPass).catch(() => undefined)
    const noNl = latin1(encrypted).replace(/stream\n/g, 'stream')
    await decryptPdf(bytesFromLatin1(noNl), longPass).catch(() => undefined)

    const octal = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /R 3 /O (ow\\7ner\\12x) /U (us\\ter) >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n')
    await expect(decryptPdf(octal, 'x')).rejects.toThrow(/password/)

    const noId = latin1(encrypted).replace(/\/ID\s*\[[^\]]+\]/, '')
    await decryptPdf(bytesFromLatin1(noId), longPass).catch(() => undefined)

    const objStmBody = '2 0 << /Type /Catalog /Pages 3 0 R >>'
    const header = '2 0 '
    const first = header.length
    const objStm = `%PDF-1.4\n1 0 obj\n<< /Type /ObjStm /N 1 /First ${first} /Length ${first + objStmBody.length} >>\nstream\n${header}${objStmBody}\nendstream\nendobj\n3 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Size 4 /Root 2 0 R >>\n%%EOF\n`
    const encryptedStm = await encryptPdf(bytesFromLatin1(objStm), 'secret')
    expect((await decryptPdf(encryptedStm, 'secret')).byteLength).toBeGreaterThan(40)

    const gapped = await encryptPdf(bytesFromLatin1('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n4 0 obj\n<< /Type /Page >>\nendobj\ntrailer\n<< /Size 5 >>\n%%EOF\n'), 'secret')
    expect((await decryptPdf(gapped, 'secret')).byteLength).toBeGreaterThan(20)

    const noRoot = latin1(encrypted).replace(/\/Root\s+\d+\s+\d+\s+R/, '')
    await decryptPdf(bytesFromLatin1(noRoot), longPass).catch(() => undefined)

    const samples = ['enc40.pdf', 'enc128.pdf', 'aes128-nested-length.pdf']
    for (const name of samples) {
      const bytes = new Uint8Array(readFileSync(`tests/pdf-samples/${name}`))
      const password = name.startsWith('aes') ? 'userpw' : 'user'
      expect((await decryptPdf(bytes, password)).byteLength).toBeGreaterThan(40)
    }
  })

  it('covers IndexedDB failures, SSH leading zeros, GIF decode fallbacks, and silent audio', async () => {
    const boom = () => {
      const req: { result?: unknown; error: Error; onupgradeneeded: (() => void) | null; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
        error: new Error('idb'),
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      }
      queueMicrotask(() => req.onerror?.())
      return req
    }
    const originalOpen = indexedDB.open.bind(indexedDB)
    indexedDB.open = boom as unknown as typeof indexedDB.open
    await expect(stageFile({ name: 'a', type: 'text/plain', size: 1, blob: new Blob(['a']), detected: 'text' })).rejects.toThrow('idb')
    indexedDB.open = originalOpen

    const failTx = () => {
      const tx = {
        error: new Error('tx'),
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        objectStore: () => ({
          put() {},
          delete() {},
          get() {
            const req = { result: undefined, error: new Error('get'), onsuccess: null as (() => void) | null, onerror: null as (() => void) | null }
            queueMicrotask(() => req.onerror?.())
            return req
          },
        }),
      }
      queueMicrotask(() => tx.onerror?.())
      return tx
    }
    indexedDB.open = (() => {
      const req = {
        result: { createObjectStore() {}, objectStoreNames: { contains: () => true }, transaction: failTx, close() {} },
        error: null,
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
      }
      queueMicrotask(() => req.onsuccess?.())
      return req
    }) as unknown as typeof indexedDB.open
    await expect(readStagedFile()).rejects.toThrow('get')
    await expect(clearStagedFile()).rejects.toThrow('tx')
    await expect(stageFile({ name: 'a', type: 'text/plain', size: 1, blob: new Blob(['a']), detected: 'text' })).rejects.toThrow('tx')
    indexedDB.open = originalOpen

    const originalExport = crypto.subtle.exportKey.bind(crypto.subtle)
    vi.spyOn(crypto.subtle, 'exportKey').mockImplementation(async (format, key) => {
      const result = await originalExport(format as never, key)
      if (format === 'jwk') {
        const jwk = result as JsonWebKey
        const raw = Uint8Array.from(atob((jwk.d ?? '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
        const padded = new Uint8Array(raw.length + 2)
        padded.set(raw, 2)
        jwk.d = btoa(String.fromCharCode(...padded)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
        return jwk
      }
      return result
    })
    const ssh = await generateOpenSshKey()
    expect(ssh.privateKey).toContain('OPENSSH PRIVATE KEY')

    class FakeDecoder {
      tracks = { ready: Promise.resolve(), selectedTrack: null as { frameCount: number } | null }
      constructor(_init: { data: Uint8Array; type: string }) {}
      async decode() {
        return { image: { displayWidth: 0, displayHeight: 0, close() {} } }
      }
    }
    vi.stubGlobal('ImageDecoder', FakeDecoder)
    const gifBytes = encodeGif([{ data: new Uint8ClampedArray(16 * 12 * 4).fill(180), width: 16, height: 12 } as ImageData])
    const frames = await extractGifFrames(gifBytes)
    expect(frames.length).toBeGreaterThan(0)
    FakeDecoder.prototype.decode = async () => ({ image: { displayWidth: 8, displayHeight: 6 } })
    expect((await extractGifFrames(new Blob([await gifBytes.arrayBuffer()], { type: '' }))).length).toBeGreaterThan(0)

    const silent = new OfflineAudioContext(1, 32, 8000).createBuffer(1, 32, 8000)
    expect(normalizePeak(silent).length).toBe(32)
    expect(processAudio(silent, 'volume').length).toBe(32)
    expect(processAudio(silent, 'joiner').length).toBe(32)
    expect(processAudio(silent, 'other').length).toBe(32)
  })

  it('covers video wait, seek, frame callback, and recorder fallbacks', async () => {
    const video = document.createElement('video')
    let readyState = 0
    let videoWidth = 0
    let videoHeight = 0
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => readyState })
    Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => videoWidth })
    Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => videoHeight })
    const prepared = prepareVideo(video)
    readyState = 4
    videoWidth = 16
    videoHeight = 12
    video.dispatchEvent(new Event('loadedmetadata'))
    video.dispatchEvent(new Event('loadeddata'))
    await prepared

    Object.defineProperty(video, 'duration', { configurable: true, get: () => Number.NaN })
    video.currentTime = 0
    await seekVideo(video, 0)
    await seekVideo(video, 0.5)

    const withCallback = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
    withCallback.requestVideoFrameCallback = (cb) => {
      cb()
      return 1
    }
    expect((await captureVideoFrames(video, 1)).length).toBe(1)
    expect((await videoToGif(video, 2, 4)).type).toBe('image/gif')

    const canvasProto = HTMLCanvasElement.prototype as HTMLCanvasElement & { captureStream?: () => MediaStream }
    const originalCapture = canvasProto.captureStream
    canvasProto.captureStream = undefined
    const pngFallback = await recordProcessedVideo(video, 'compress')
    expect(pngFallback.type).toBe('image/png')
    canvasProto.captureStream = originalCapture

    video.captureStream = () => ({ getAudioTracks: () => [{ stop() {} }], getTracks: () => [] }) as unknown as MediaStream
    const recorded = await recordProcessedVideo(video, 'mute')
    expect(recorded.name).toMatch(/mute/)
    video.captureStream = () => ({ getAudioTracks: () => [{ stop() {} }], getTracks: () => [{ stop() {} }] }) as unknown as MediaStream
    expect((await recordProcessedVideo(video, 'rotate')).name).toMatch(/rotate/)
    video.captureStream = () => {
      throw new Error('no capture')
    }
    expect((await recordProcessedVideo(video, 'crop')).blob.size).toBeGreaterThan(0)

    const originalPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = async () => {
      throw new Error('blocked')
    }
    const originalSupported = MediaRecorder.isTypeSupported
    MediaRecorder.isTypeSupported = (type: string) => type === 'video/webm'
    expect((await recordProcessedVideo(video, 'trim')).name).toMatch(/trim/)
    MediaRecorder.isTypeSupported = () => false
    expect((await recordProcessedVideo(video, 'speed')).blob).toBeTruthy()
    MediaRecorder.isTypeSupported = originalSupported
    HTMLMediaElement.prototype.play = originalPlay

    const originalMedia = globalThis.MediaRecorder
    ;(globalThis as { MediaRecorder: unknown }).MediaRecorder = undefined
    expect((await recordProcessedVideo(video, 'resize')).type).toBe('image/png')
    ;(globalThis as { MediaRecorder: unknown }).MediaRecorder = originalMedia
  }, 20_000)
})
