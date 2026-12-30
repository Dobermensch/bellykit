import { canvasToBlob } from './image'
import { encodeGif } from './gif'

function waitFor(video: HTMLVideoElement, event: string, timeout = 1500) {
  if (event === 'loadeddata' && video.readyState >= 2) return Promise.resolve()
  if (event === 'loadedmetadata' && video.readyState >= 1) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      video.removeEventListener(event, finish)
      resolve()
    }
    video.addEventListener(event, finish)
    setTimeout(finish, timeout)
  })
}

export async function prepareVideo(video: HTMLVideoElement) {
  if (video.readyState < 1) await waitFor(video, 'loadedmetadata')
  if (video.readyState < 2) await waitFor(video, 'loadeddata')
  const started = Date.now()
  while ((!video.videoWidth || !video.videoHeight) && Date.now() - started < 2000) {
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
}

export function seekVideo(video: HTMLVideoElement, time: number) {
  const target = Math.max(0, time)
  if (Math.abs((video.currentTime || 0) - target) < 0.001 && video.readyState >= 2) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      video.removeEventListener('seeked', finish)
      resolve()
    }
    video.addEventListener('seeked', finish)
    video.currentTime = target
    setTimeout(finish, 1200)
  })
}

async function drawReadyFrame(video: HTMLVideoElement, ctx: CanvasRenderingContext2D, width: number, height: number) {
  await prepareVideo(video)
  const frameVideo = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
  if (frameVideo.requestVideoFrameCallback) {
    await new Promise<void>((resolve) => {
      frameVideo.requestVideoFrameCallback?.(() => resolve())
      setTimeout(resolve, 200)
    })
  }
  ctx.drawImage(video, 0, 0, width, height)
}

export async function captureVideoFrames(video: HTMLVideoElement, count: number) {
  await prepareVideo(video)
  const frames: ImageData[] = []
  const width = Math.max(1, video.videoWidth || 160)
  const height = Math.max(1, video.videoHeight || 120)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  for (let i = 0; i < count; i++) {
    const time = count === 1 ? Math.min(0.05, duration / 2) : (duration * i) / Math.max(1, count - 1) * 0.98
    await seekVideo(video, i === 0 ? Math.min(0.04, duration / 4) : time)
    await drawReadyFrame(video, ctx, width, height)
    frames.push(ctx.getImageData(0, 0, width, height))
  }
  return frames
}

export async function videoToGif(video: HTMLVideoElement, frames?: number, delayCs?: number) {
  await prepareVideo(video)
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  const count = frames ?? Math.max(8, Math.round(duration * 8))
  const delay = delayCs ?? Math.max(2, Math.round((duration * 100) / count))
  return encodeGif(await captureVideoFrames(video, count), delay)
}

function recordingStream(video: HTMLVideoElement, canvas: HTMLCanvasElement, mute: boolean) {
  const canvasStream = canvas.captureStream?.(24)
  if (!canvasStream) return null
  if (mute || typeof MediaStream === 'undefined') return canvasStream
  try {
    const source = video.captureStream?.()
    const audio = source?.getAudioTracks?.() ?? []
    if (!audio.length) return canvasStream
    return new MediaStream([...canvasStream.getVideoTracks(), ...audio])
  } catch {
    return canvasStream
  }
}

export async function recordProcessedVideo(video: HTMLVideoElement, mode: string) {
  await prepareVideo(video)
  const srcW = Math.max(1, video.videoWidth || 160)
  const srcH = Math.max(1, video.videoHeight || 120)
  const canvas = document.createElement('canvas')
  const scale = mode === 'resize' || mode === 'compress' ? 0.5 : 1
  canvas.width = mode === 'rotate' ? Math.max(1, Math.round(srcH * scale)) : Math.max(1, Math.round(srcW * scale))
  canvas.height = mode === 'rotate' ? Math.max(1, Math.round(srcW * scale)) : Math.max(1, Math.round(srcH * scale))
  const ctx = canvas.getContext('2d')!
  const draw = () => {
    ctx.save()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (mode === 'rotate') {
      ctx.translate(canvas.width, 0)
      ctx.rotate(Math.PI / 2)
      ctx.drawImage(video, 0, 0, canvas.height, canvas.width)
    } else if (mode === 'crop') {
      ctx.drawImage(video, srcW * 0.25, srcH * 0.25, srcW * 0.5, srcH * 0.5, 0, 0, canvas.width, canvas.height)
    } else {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    }
    ctx.restore()
  }
  draw()
  if (mode === 'speed') video.playbackRate = 1.5
  await seekVideo(video, 0)
  try { await video.play() } catch { /* autoplay may be blocked; frames still draw */ }
  const capture = recordingStream(video, canvas, mode === 'mute')
  if (!capture || typeof MediaRecorder === 'undefined') {
    return { blob: await canvasToBlob(canvas), type: 'image/png', name: `${mode}.png` }
  }
  const mime = MediaRecorder.isTypeSupported?.('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : MediaRecorder.isTypeSupported?.('video/webm') ? 'video/webm' : ''
  const recorder = mime ? new MediaRecorder(capture, { mimeType: mime }) : new MediaRecorder(capture)
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })
  recorder.start(100)
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  const limit = mode === 'trim' ? Math.min(duration, Math.max(0.5, duration / 2)) : duration
  const started = performance.now()
  await new Promise<void>((resolve) => {
    const tick = () => {
      draw()
      const elapsed = (performance.now() - started) / 1000
      const reached = video.currentTime >= limit - 0.04 || (video.currentTime < 0.01 && elapsed >= limit)
      if (reached || video.ended) resolve()
      else setTimeout(tick, 40)
    }
    tick()
  })
  video.pause()
  recorder.stop()
  await stopped
  capture.getTracks?.().forEach((track) => track.stop?.())
  const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' })
  return { blob, type: blob.type, name: `${mode}.webm` }
}
