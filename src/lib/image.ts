export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not decode image'))
      img.src = url
    })
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality = 0.92) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Export failed'))), type, quality)
  })
}

export function drawToCanvas(img: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function processPixels(
  img: HTMLImageElement,
  fn: (data: Uint8ClampedArray, width: number, height: number) => void,
) {
  const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
  const ctx = canvas.getContext('2d')!
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  fn(image.data, canvas.width, canvas.height)
  ctx.putImageData(image, 0, 0)
  return canvas
}

export function mimeForFormat(format: string) {
  if (format === 'jpeg' || format === 'jpg') return 'image/jpeg'
  if (format === 'webp') return 'image/webp'
  return 'image/png'
}

export function extForFormat(format: string) {
  if (format === 'jpeg' || format === 'jpg') return 'jpg'
  if (format === 'webp') return 'webp'
  return 'png'
}
