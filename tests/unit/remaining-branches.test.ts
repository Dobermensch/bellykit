import { describe, expect, it } from 'vitest'
import { htmlToPdf, slidesToPdf } from '../../src/lib/pdf'
import { prepareVideo, recordProcessedVideo, seekVideo } from '../../src/lib/videoTools'
import { removeSilence } from '../../src/lib/audioFx'
import { PDFDocument } from 'pdf-lib'

describe('remaining branch coverage', () => {
  it('covers html layout, video readiness, and partial silence', async () => {
    const html = await PDFDocument.load(await (await htmlToPdf('<h2>Section</h2><ul><li>One</li></ul><div>Block</div><span>Loose</span>')).arrayBuffer())
    expect(html.getPageCount()).toBeGreaterThan(0)
    const long = `<p>${'word '.repeat(40)}</p>`.repeat(80)
    const pages = await PDFDocument.load(await (await htmlToPdf(long)).arrayBuffer())
    expect(pages.getPageCount()).toBeGreaterThan(1)
    const slides = await PDFDocument.load(await (await slidesToPdf(['', 'short'])).arrayBuffer())
    expect(slides.getPageCount()).toBe(2)

    const video = document.createElement('video')
    Object.defineProperty(video, 'readyState', { configurable: true, get() { return 0 } })
    const pending = prepareVideo(video)
    video.dispatchEvent(new Event('loadedmetadata'))
    video.dispatchEvent(new Event('loadeddata'))
    await pending
    video.currentTime = 0.2
    await seekVideo(video, 0.5)

    const media = document.createElement('video')
    Object.defineProperty(media, 'duration', { value: 0.05 })
    const recorded = await recordProcessedVideo(media, 'mute')
    expect(recorded.name).toMatch(/webm|png/)

    const ctx = new OfflineAudioContext(1, 4000, 8000)
    const buffer = ctx.createBuffer(1, 4000, 8000)
    const data = buffer.getChannelData(0)
    data.fill(0.4)
    data.fill(0, 1000, 3000)
    expect(removeSilence(buffer).length).toBeLessThan(buffer.length)
    await htmlToPdf('<p></p><section></section><h1>Title</h1>   ')
    const supported = MediaRecorder.isTypeSupported
    MediaRecorder.isTypeSupported = (type: string) => type === 'video/webm'
    const mimeVideo = document.createElement('video')
    Object.defineProperty(mimeVideo, 'duration', { value: 0.05 })
    expect((await recordProcessedVideo(mimeVideo, 'rotate')).name).toMatch(/webm|png/)
    MediaRecorder.isTypeSupported = supported
    const ready = document.createElement('video')
    await prepareVideo(ready)
    await seekVideo(ready, ready.currentTime || 0)
    const clip = document.createElement('video')
    Object.defineProperty(clip, 'duration', { value: 0.05 })
    expect((await recordProcessedVideo(clip, 'compress')).name).toMatch(/webm|png/)
    expect((await recordProcessedVideo(clip, 'trim')).name).toMatch(/webm|png/)
    expect((await recordProcessedVideo(clip, 'speed')).name).toMatch(/webm|png/)
  })
})
