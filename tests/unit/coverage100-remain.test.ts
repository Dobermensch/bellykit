import { PDFDocument, PDFName } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { applyNamedEffect } from '../../src/lib/imageTools'
import { decryptPdf, encryptPdf } from '../../src/lib/pdfCrypt'
import { inspectPdf, redactPdf } from '../../src/lib/pdfTools'
import { prepareVideo, recordProcessedVideo } from '../../src/lib/videoTools'

describe('remaining reachable library branches', () => {
  it('hits green-screen fallthrough, missing PDF trailer fields, and video readiness races', async () => {
    const { createCanvas } = await import('canvas')
    const canvas = createCanvas(8, 8)
    canvas.getContext('2d').fillStyle = '#cc2222'
    canvas.getContext('2d').fillRect(0, 0, 8, 8)
    const img = await (await import('../../src/lib/image')).loadImage(new File([canvas.toBuffer('image/png')], 'red.png', { type: 'image/png' }))
    expect(applyNamedEffect(img, 'emboss', 1).width).toBe(8)
    expect(applyNamedEffect(img, 'green', 1).width).toBe(8)
    expect(applyNamedEffect(img, 'removebg', 1).width).toBe(8)

    const doc = await PDFDocument.create()
    const page = doc.addPage([100, 80])
    page.drawText('CONFIDENTIAL', { x: 10, y: 40, size: 12 })
    const encrypted = await encryptPdf(await doc.save(), 'secret')
    const text = Array.from(encrypted, (b) => String.fromCharCode(b)).join('')
    const noId = text.replace(/\/ID\s*\[[^\]]+\]/g, '')
    await decryptPdf(Uint8Array.from(noId, (ch) => ch.charCodeAt(0)), 'secret').catch(() => undefined)

    const bare = await PDFDocument.create()
    bare.addPage([80, 60])
    const producer = PDFDocument.prototype.getProducer
    PDFDocument.prototype.getProducer = () => ''
    expect(await inspectPdf(new Blob([await bare.save()], { type: 'application/pdf' }), 'structure')).toContain('Producer: (none)')
    PDFDocument.prototype.getProducer = producer

    const empty = await PDFDocument.create()
    const emptyPage = empty.addPage([80, 60])
    emptyPage.node.delete(PDFName.of('Contents'))
    expect((await redactPdf(new Blob([await empty.save()], { type: 'application/pdf' }), 'X')).size).toBeGreaterThan(20)

    const video = document.createElement('video')
    let reads = 0
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => (++reads <= 2 ? 1 : 4) })
    Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 16 })
    Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 12 })
    await prepareVideo(video)

    HTMLCanvasElement.prototype.captureStream = () => ({
      getVideoTracks: () => [{ stop() {} }],
      getTracks: () => [{ stop() {} }],
    }) as unknown as MediaStream
    video.captureStream = () => ({ getAudioTracks: () => [], getTracks: () => [] }) as unknown as MediaStream
    const originalStream = globalThis.MediaStream
    // @ts-expect-error cover missing MediaStream
    globalThis.MediaStream = undefined
    Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
    expect((await recordProcessedVideo(video, 'rotate')).blob.size).toBeGreaterThan(0)
    globalThis.MediaStream = originalStream
    expect((await recordProcessedVideo(video, 'rotate')).blob.size).toBeGreaterThan(0)
  })
})
