import { canvasToBlob, drawToCanvas, loadImage, processPixels } from './image'

export function pngToIco(png: ArrayBuffer, width: number, height: number) {
  const bytes = new Uint8Array(png)
  const out = new Uint8Array(22 + bytes.length)
  const view = new DataView(out.buffer)
  view.setUint16(0, 0, true)
  view.setUint16(2, 1, true)
  view.setUint16(4, 1, true)
  out[6] = width >= 256 ? 0 : width
  out[7] = height >= 256 ? 0 : height
  out[8] = 0
  out[9] = 0
  view.setUint16(10, 1, true)
  view.setUint16(12, 32, true)
  view.setUint32(14, bytes.length, true)
  view.setUint32(18, 22, true)
  out.set(bytes, 22)
  return new Blob([out], { type: 'image/x-icon' })
}

export async function renderTextImage(text: string, width: number, height: number, background = '#102426') {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#f4f7f6'
  ctx.font = `${Math.max(12, Math.round(height / 12))}px monospace`
  const lines = text.split('\n').slice(0, 24)
  lines.forEach((line, i) => ctx.fillText(line.slice(0, 80), 16, 28 + i * Math.max(16, height / 16)))
  return canvas
}

export async function fitImage(file: Blob, width: number, height: number) {
  const img = await loadImage(file)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h)
  return canvas
}

export function extractPalette(data: Uint8ClampedArray, limit = 6) {
  const counts = new Map<string, number>()
  for (let i = 0; i < data.length; i += 16) {
    const key = [data[i], data[i + 1], data[i + 2]].map((v) => Math.round(v / 16) * 16).join(',')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([key]) => {
    const [r, g, b] = key.split(',').map(Number)
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
  })
}

export function readJpegExif(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 'No EXIF block. This file is not a JPEG.'
  let offset = 2
  while (offset < bytes.length - 4) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3]
    if (marker === 0xe1) {
      const block = bytes.slice(offset + 4, offset + 2 + size)
      const text = new TextDecoder('latin1').decode(block)
      const make = text.includes('Exif') ? 'EXIF block present' : 'APP1 block present'
      return `${make}\nAPP1 bytes: ${size}`
    }
    offset += 2 + size
  }
  return 'No EXIF block found'
}

export async function stripImageMetadata(file: Blob) {
  const img = await loadImage(file)
  const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
  const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test((file as File).name || '')
  return canvasToBlob(canvas, jpeg ? 'image/jpeg' : 'image/png', 0.92)
}

export function applyNamedEffect(img: HTMLImageElement, mode: string, amount: number) {
  return processPixels(img, (data, w, h) => {
    const copy = new Uint8ClampedArray(data)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const r = copy[i], g = copy[i + 1], b = copy[i + 2]
      if (mode === 'colorize') {
        const l = (r + g + b) / 3
        data[i] = Math.min(255, l * 0.7 + amount)
        data[i + 1] = Math.min(255, l * 0.45)
        data[i + 2] = Math.min(255, l * 0.9)
      } else if (mode === 'sketch') {
        const j = (y * w + Math.min(w - 1, x + 1)) * 4
        const d = Math.abs(r - copy[j]) + Math.abs(g - copy[j + 1]) + Math.abs(b - copy[j + 2])
        const v = 255 - Math.min(255, d * 3)
        data[i] = data[i + 1] = data[i + 2] = v
      } else if (mode === 'edge') {
        const j = (y * w + Math.min(w - 1, x + 1)) * 4
        const d = Math.abs(r - copy[j]) + Math.abs(g - copy[j + 1]) + Math.abs(b - copy[j + 2])
        data[i] = data[i + 1] = data[i + 2] = Math.min(255, d * 2)
      } else if (mode === 'pixelart') {
        const block = Math.max(4, amount)
        const px = Math.floor(x / block) * block
        const py = Math.floor(y / block) * block
        const j = (Math.min(h - 1, py) * w + Math.min(w - 1, px)) * 4
        data[i] = Math.round(copy[j] / 32) * 32
        data[i + 1] = Math.round(copy[j + 1] / 32) * 32
        data[i + 2] = Math.round(copy[j + 2] / 32) * 32
      } else if (mode === 'halftone') {
        const block = Math.max(3, amount)
        const cx = x % block - block / 2
        const cy = y % block - block / 2
        const l = (r + g + b) / 3
        const radius = ((255 - l) / 255) * (block / 2)
        const on = Math.hypot(cx, cy) < radius
        data[i] = data[i + 1] = data[i + 2] = on ? 20 : 245
      } else if (mode === 'removebg') {
        if (r > 235 && g > 235 && b > 235) data[i + 3] = 0
      } else if (mode === 'green') {
        if (g > r + 30 && g > b + 30) data[i + 3] = 0
      }
    }
  })
}
