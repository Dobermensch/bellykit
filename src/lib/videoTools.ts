import { canvasToBlob } from './image'
import { encodeGif } from './gif'

export function seekVideo(video: HTMLVideoElement, time: number) {
  if (Math.abs((video.currentTime || 0) - time) < 0.001) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      video.removeEventListener('seeked', finish)
      resolve()
    }
    video.addEventListener('seeked', finish)
    video.currentTime = time
    setTimeout(finish, 1200)
  })
}

export async function captureVideoFrames(video: HTMLVideoElement, count: number) {
  const frames: ImageData[] = []
  const width = Math.max(1, video.videoWidth || 160)
  const height = Math.max(1, video.videoHeight || 120)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  for (let i = 0; i < count; i++) {
    await seekVideo(video, (duration * i) / count)
    ctx.drawImage(video, 0, 0, width, height)
    frames.push(ctx.getImageData(0, 0, width, height))
  }
  return frames
}

export async function videoToGif(video: HTMLVideoElement) {
  const frames = await captureVideoFrames(video, 6)
  return encodeGif(frames, 12)
}

export async function recordProcessedVideo(video: HTMLVideoElement, mode: string) {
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
  const capture = canvas.captureStream?.(12)
  if (!capture || typeof MediaRecorder === 'undefined') {
    return { blob: await canvasToBlob(canvas), type: 'image/png', name: `${mode}.png` }
  }
  const mime = MediaRecorder.isTypeSupported?.('video/webm') ? 'video/webm' : ''
  const recorder = mime ? new MediaRecorder(capture, { mimeType: mime }) : new MediaRecorder(capture)
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })
  recorder.start()
  if (mode === 'speed') video.playbackRate = 1.5
  if (mode === 'trim') await seekVideo(video, 0)
  try { await video.play() } catch { /* autoplay may be blocked; frames still draw */ }
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  const limit = mode === 'trim' ? Math.min(1, duration) : Math.min(2, duration)
  const started = Date.now()
  await new Promise<void>((resolve) => {
    const tick = () => {
      draw()
      if ((Date.now() - started) / 1000 >= limit || video.ended) resolve()
      else setTimeout(tick, 40)
    }
    tick()
  })
  video.pause()
  recorder.stop()
  await stopped
  const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' })
  return { blob, type: blob.type, name: `${mode}.webm` }
}
