export type DetectedKind =
  | 'image'
  | 'pdf'
  | 'json'
  | 'csv'
  | 'zip'
  | 'svg'
  | 'audio'
  | 'video'
  | 'text'
  | 'dxf'
  | 'font'
  | 'unknown'

function startsWith(bytes: Uint8Array, sig: number[]) {
  return sig.every((b, i) => bytes[i] === b)
}

export async function detectFile(file: File): Promise<{ kind: DetectedKind; label: string; mime: string }> {
  const buf = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  const name = file.name.toLowerCase()
  const mime = file.type || 'application/octet-stream'

  if (name.endsWith('.dxf') || mime === 'image/vnd.dxf' || mime === 'application/dxf') return { kind: 'dxf', label: 'DXF drawing', mime: 'application/dxf' }
  if (name.endsWith('.svg') || mime === 'image/svg+xml') return { kind: 'svg', label: 'SVG graphic', mime: 'image/svg+xml' }
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47]) || mime.startsWith('image/png')) return { kind: 'image', label: 'PNG image', mime: 'image/png' }
  if (startsWith(buf, [0xff, 0xd8, 0xff]) || mime === 'image/jpeg') return { kind: 'image', label: 'JPEG image', mime: 'image/jpeg' }
  if (startsWith(buf, [0x47, 0x49, 0x46]) || mime === 'image/gif') return { kind: 'image', label: 'GIF image', mime: 'image/gif' }
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && buf[8] === 0x57 && buf[9] === 0x45) return { kind: 'image', label: 'WebP image', mime: 'image/webp' }
  if (mime.startsWith('image/')) return { kind: 'image', label: mime, mime }
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46]) || mime === 'application/pdf' || name.endsWith('.pdf')) return { kind: 'pdf', label: 'PDF document', mime: 'application/pdf' }
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) || name.endsWith('.zip')) return { kind: 'zip', label: 'ZIP archive', mime: 'application/zip' }
  if (name.endsWith('.json') || mime === 'application/json') return { kind: 'json', label: 'JSON data', mime: 'application/json' }
  if (name.endsWith('.csv') || mime === 'text/csv') return { kind: 'csv', label: 'CSV table', mime: 'text/csv' }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/.test(name)) return { kind: 'audio', label: 'Audio file', mime }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov)$/.test(name)) return { kind: 'video', label: 'Video file', mime }
  if (/\.(ttf|otf|woff2?)$/.test(name)) return { kind: 'font', label: 'Font file', mime }
  if (mime.startsWith('text/') || /\.(txt|md|html|css|js|ts|xml|yml|yaml)$/.test(name)) {
    const text = await file.slice(0, 400).text()
    const trimmed = text.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return { kind: 'json', label: 'JSON-like text', mime: 'application/json' }
    if (trimmed.includes(',') && trimmed.includes('\n')) return { kind: 'csv', label: 'Delimited text', mime: 'text/csv' }
    return { kind: 'text', label: 'Text file', mime: mime || 'text/plain' }
  }
  return { kind: 'unknown', label: mime || 'Unknown file', mime }
}

export const KIND_TOOLS: Record<DetectedKind, string[]> = {
  image: ['image-compress', 'image-resize', 'image-convert', 'image-crop', 'photo-editor', 'images-to-pdf', 'favicon-generator', 'exif-remover'],
  pdf: ['pdf-merge', 'pdf-split', 'pdf-compress', 'pdf-to-images', 'pdf-to-text', 'pdf-rotate', 'pdf-watermark'],
  json: ['json-formatter', 'json-studio', 'json-to-csv', 'json-validator', 'json-minifier', 'yaml-to-json'],
  csv: ['csv-to-json', 'csv-studio', 'json-to-csv', 'csv-to-sql'],
  zip: ['zip-extract', 'zip-create', 'file-inspector'],
  svg: ['svg-to-png', 'svg-optimizer', 'image-convert'],
  audio: ['audio-trimmer', 'audio-waveform', 'audio-inspector', 'tone-generator'],
  video: ['video-frames', 'video-inspector', 'gif-maker'],
  text: ['word-counter', 'markdown-preview', 'text-cleaner', 'case-converter'],
  dxf: ['dxf-viewer', 'file-inspector'],
  font: ['file-inspector', 'hex-viewer'],
  unknown: ['file-inspector', 'hex-viewer', 'file-hash', 'zip-create'],
}
