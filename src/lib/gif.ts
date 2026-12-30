export function encodeGif(frames: ImageData[], delayCs = 20) {
  const width = frames[0].width
  const height = frames[0].height
  const bytes: number[] = []
  const push = (...n: number[]) => bytes.push(...n)
  const str = (s: string) => {
    for (const ch of s) bytes.push(ch.charCodeAt(0))
  }
  str('GIF89a')
  push(width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0)
  for (let i = 0; i < 256; i++) {
    const r = Math.round(((i >> 5) & 7) * 255 / 7)
    const g = Math.round(((i >> 2) & 7) * 255 / 7)
    const b = Math.round((i & 3) * 255 / 3)
    push(r, g, b)
  }
  str('!\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00')
  for (const frame of frames) {
    push(0x21, 0xf9, 0x04, 0x00, delayCs & 255, delayCs >> 8, 0x00, 0x00)
    push(0x2c, 0, 0, 0, 0, width & 255, width >> 8, height & 255, height >> 8, 0)
    const indexed = new Uint8Array(width * height)
    for (let i = 0, p = 0; i < frame.data.length; i += 4, p++) {
      const r = Math.min(7, Math.round(frame.data[i] * 7 / 255))
      const g = Math.min(7, Math.round(frame.data[i + 1] * 7 / 255))
      const b = Math.min(3, Math.round(frame.data[i + 2] * 3 / 255))
      indexed[p] = (r << 5) | (g << 2) | b
    }
    const lzw = lzwEncode(indexed, 8)
    push(8)
    for (let i = 0; i < lzw.length; i += 255) {
      const chunk = lzw.slice(i, i + 255)
      push(chunk.length, ...chunk)
    }
    push(0)
  }
  push(0x3b)
  return new Blob([Uint8Array.from(bytes).buffer], { type: 'image/gif' })
}

function lzwEncode(data: Uint8Array, minCodeSize: number) {
  const clear = 1 << minCodeSize
  const end = clear + 1
  let codeSize = minCodeSize + 1
  let dict = new Map<string, number>()
  const reset = () => {
    dict = new Map()
    for (let i = 0; i < clear; i++) dict.set(String.fromCharCode(i), i)
    codeSize = minCodeSize + 1
  }
  reset()
  let next = end + 1
  const out: number[] = []
  let buf = 0
  let bits = 0
  const write = (code: number) => {
    buf |= code << bits
    bits += codeSize
    while (bits >= 8) {
      out.push(buf & 255)
      buf >>= 8
      bits -= 8
    }
  }
  write(clear)
  let w = String.fromCharCode(data[0] ?? 0)
  for (let i = 1; i < data.length; i++) {
    const k = String.fromCharCode(data[i])
    const wk = w + k
    if (dict.has(wk)) {
      w = wk
      continue
    }
    write(dict.get(w)!)
    if (next < 4096) {
      dict.set(wk, next++)
      if (next > (1 << codeSize) && codeSize < 12) codeSize++
    } else {
      write(clear)
      reset()
      next = end + 1
    }
    w = k
  }
  write(dict.get(w)!)
  write(end)
  if (bits) out.push(buf & 255)
  return out
}
