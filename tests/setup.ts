import { createCanvas, type Canvas } from 'canvas'
import { pathToFileURL } from 'node:url'
import '@testing-library/jest-dom/vitest'

;(globalThis as { BELLYKIT_PDF_WORKER?: string }).BELLYKIT_PDF_WORKER = pathToFileURL('/workspace/node_modules/pdfjs-dist/build/pdf.worker.min.mjs').href
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

const mapProto = Map.prototype as Map<unknown, unknown> & { getOrInsertComputed?: (key: unknown, callback: (key: unknown) => unknown) => unknown }
if (!mapProto.getOrInsertComputed) {
  mapProto.getOrInsertComputed = function getOrInsertComputed(key, callback) {
    if (!this.has(key)) this.set(key, callback(key))
    return this.get(key)
  }
}

const weakProto = WeakMap.prototype as WeakMap<object, unknown> & { getOrInsertComputed?: (key: object, callback: (key: object) => unknown) => unknown }
if (!weakProto.getOrInsertComputed) {
  weakProto.getOrInsertComputed = function getOrInsertComputed(key, callback) {
    if (!this.has(key)) this.set(key, callback(key))
    return this.get(key)
  }
}

const bytesProto = Uint8Array.prototype as Uint8Array & { toHex?: () => string; toBase64?: () => string }
if (!bytesProto.toHex) {
  bytesProto.toHex = function toHex() {
    return [...this].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})

const objectUrls = new Map<string, Blob>()
let objectUrlId = 0

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  decoding = 'async'
  naturalWidth = 16
  naturalHeight = 12
  width = 16
  height = 12
  source: Canvas | null = null
  set src(value: string) {
    const blob = objectUrls.get(value)
    if (!blob) {
      queueMicrotask(() => this.onload?.())
      return
    }
    void blob.arrayBuffer().then(async (buf) => {
      const { loadImage: loadCanvasImage, createCanvas } = await import('canvas')
      const bytes = Buffer.from(buf)
      const img = bytes.subarray(0, 4).toString() === '<svg' || blob.type.includes('svg')
        ? createCanvas(16, 16)
        : await loadCanvasImage(bytes)
      this.naturalWidth = img.width
      this.naturalHeight = img.height
      this.width = img.width
      this.height = img.height
      this.source = img as unknown as Canvas
      this.onload?.()
    }).catch(() => this.onerror?.())
  }
}

Object.defineProperty(globalThis, 'Image', { writable: true, value: FakeImage })

const ctx = {
  canvas: null as unknown,
  fillStyle: '',
  strokeStyle: '',
  font: '',
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  filter: 'none',
  lineWidth: 1,
  fillRect() {},
  clearRect() {},
  drawImage() {},
  getImageData(_x: number, _y: number, w: number, h: number) {
    return { data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4).fill(180), width: w, height: h }
  },
  putImageData() {},
  createLinearGradient() {
    return { addColorStop() {} }
  },
  measureText(text: string) {
    return { width: text.length * 7 }
  },
  beginPath() {},
  closePath() {},
  moveTo() {},
  lineTo() {},
  stroke() {},
  fill() {},
  arc() {},
  clip() {},
  save() {},
  restore() {},
  translate() {},
  rotate() {},
  scale() {},
  setTransform() {},
  fillText() {},
  strokeText() {},
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
  },
}

const backings = new WeakMap<HTMLCanvasElement, Canvas>()
function backing(el: HTMLCanvasElement) {
  const width = Math.max(1, el.width || 1)
  const height = Math.max(1, el.height || 1)
  let canvas = backings.get(el)
  if (!canvas || canvas.width !== width || canvas.height !== height) {
    canvas = createCanvas(width, height)
    backings.set(el, canvas)
  }
  return canvas
}

HTMLCanvasElement.prototype.getContext = function getContext() {
  const context = backing(this).getContext('2d')
  const draw = context.drawImage.bind(context)
  context.drawImage = ((...args: unknown[]) => {
    const image = args[0] as { source?: Canvas | null }
    if (image?.source) args[0] = image.source
    try {
      return (draw as (...inner: unknown[]) => unknown)(...args)
    } catch {
      return undefined
    }
  }) as typeof context.drawImage
  return context as unknown as CanvasRenderingContext2D
}
HTMLCanvasElement.prototype.captureStream = function captureStream() {
  return { getTracks: () => [{ stop() {} }] } as unknown as MediaStream
}
HTMLCanvasElement.prototype.toBlob = function toBlob(cb, type) {
  const mime = type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  const buffer = backing(this).toBuffer(mime)
  cb(new Blob([buffer], { type: mime }))
}
HTMLCanvasElement.prototype.toDataURL = function toDataURL(type) {
  return backing(this).toDataURL(type === 'image/jpeg' ? 'image/jpeg' : 'image/png')
}

URL.createObjectURL = (blob: Blob) => {
  const url = `blob:bellykit-${++objectUrlId}`
  objectUrls.set(url, blob)
  return url
}
URL.revokeObjectURL = (url: string) => {
  objectUrls.delete(url)
}

Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: { writeText: vi.fn(async () => {}) },
})

class FakeAudioBuffer {
  numberOfChannels = 2
  sampleRate = 8000
  length = 800
  duration = 0.1
  channels = [new Float32Array(this.length), new Float32Array(this.length)]
  constructor() {
    for (let i = 0; i < this.length; i++) {
      this.channels[0][i] = i < this.length / 2 ? 0 : 0.2
      this.channels[1][i] = i < this.length / 2 ? 0 : 0.1
    }
  }
  getChannelData(channel = 0) {
    return this.channels[channel] ?? this.channels[0]
  }
}

class FakeAudioContext {
  currentTime = 0
  destination = {}
  createOscillator() {
    return { type: 'sine', frequency: { value: 440, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }
  }
  createBufferSource() {
    return { buffer: null, connect() {}, start() {}, stop() {} }
  }
  createChannelMerger() {
    return { connect() {} }
  }
  createGain() {
    return { gain: { value: 0.2 }, connect() {} }
  }
  createBuffer(ch: number, length: number, rate: number) {
    const channels = Array.from({ length: Math.max(1, ch) }, () => new Float32Array(length))
    return { numberOfChannels: channels.length, sampleRate: rate, length, duration: length / rate, getChannelData: (index = 0) => channels[index] ?? channels[0] }
  }
  async decodeAudioData() {
    return new FakeAudioBuffer()
  }
  async close() {}
}

class FakeOfflineAudioContext extends FakeAudioContext {
  constructor(_ch: number, length: number, rate: number) {
    super()
    this.length = length
    this.rate = rate
  }
  length = 800
  rate = 8000
  async startRendering() {
    return new FakeAudioBuffer()
  }
}

Object.defineProperty(globalThis, 'AudioContext', { writable: true, value: FakeAudioContext })
Object.defineProperty(globalThis, 'OfflineAudioContext', { writable: true, value: FakeOfflineAudioContext })

class FakeMediaRecorder {
  state = 'inactive'
  mimeType = 'video/webm'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  static isTypeSupported() { return true }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['rec'], { type: 'audio/webm' }) })
    this.onstop?.()
  }
}
Object.defineProperty(globalThis, 'MediaRecorder', { writable: true, value: FakeMediaRecorder })

Object.defineProperty(navigator, 'mediaDevices', {
  configurable: true,
  value: {
    getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
    getDisplayMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
  },
})

Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return 4 } })
HTMLMediaElement.prototype.play = async () => {}
HTMLMediaElement.prototype.pause = () => {}
Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get() { return 0.2 } })
Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get() { return 16 } })
Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get() { return 12 } })
Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
  configurable: true,
  get() { return this._time ?? 0 },
  set(value: number) {
    this._time = value
    queueMicrotask(() => {
      this.onseeked?.(new Event('seeked'))
      this.dispatchEvent(new Event('seeked'))
    })
  },
})

class FakeFontFace {
  family: string
  status = 'loaded'
  constructor(family: string, _source: BufferSource) {
    this.family = family
  }
  async load() { return this }
}
Object.defineProperty(globalThis, 'FontFace', { writable: true, value: FakeFontFace })
if (!document.fonts) {
  Object.defineProperty(document, 'fonts', { value: { add() {} } })
}
