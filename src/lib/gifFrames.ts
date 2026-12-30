import { canvasToBlob } from './image'

export function gifFrameCount(bytes: Uint8Array) {
  let frames = 0
  for (let i = 0; i < bytes.length; i++) if (bytes[i] === 0x2c) frames++
  return frames
}

export async function extractGifFrames(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const blobs: Blob[] = []
  const Decoder = (globalThis as { ImageDecoder?: new (init: { data: Uint8Array; type: string }) => {
    tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
    decode: (opts: { frameIndex: number }) => Promise<{ image: CanvasImageSource & { displayWidth?: number; displayHeight?: number; close?: () => void } }>
  } }).ImageDecoder
  if (Decoder) {
    const decoder = new Decoder({ data: bytes, type: file.type || 'image/gif' })
    await decoder.tracks.ready
    const count = decoder.tracks.selectedTrack?.frameCount || gifFrameCount(bytes) || 1
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      const canvas = document.createElement('canvas')
      canvas.width = image.displayWidth || 1
      canvas.height = image.displayHeight || 1
      canvas.getContext('2d')!.drawImage(image, 0, 0)
      blobs.push(await canvasToBlob(canvas))
      image.close?.()
    }
    return blobs
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not decode GIF'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || 1
    canvas.height = img.naturalHeight || 1
    canvas.getContext('2d')!.drawImage(img, 0, 0)
    blobs.push(await canvasToBlob(canvas))
    return blobs
  } finally {
    URL.revokeObjectURL(url)
  }
}
