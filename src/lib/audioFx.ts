export type AudioMode =
  | 'converter'
  | 'joiner'
  | 'extract'
  | 'normalize'
  | 'silence'
  | 'mono'
  | 'pitch'
  | 'speed'
  | 'tempo'
  | 'volume'
  | 'fade'
  | 'inspect'
  | 'spectrogram'
  | string

function channelData(buffer: AudioBuffer, channel: number) {
  return buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1))
}

export function mixToMono(buffer: AudioBuffer) {
  const out = new OfflineAudioContext(1, buffer.length, buffer.sampleRate).createBuffer(1, buffer.length, buffer.sampleRate)
  const dest = out.getChannelData(0)
  for (let i = 0; i < buffer.length; i++) {
    let sum = 0
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) sum += channelData(buffer, ch)[i]
    dest[i] = sum / buffer.numberOfChannels
  }
  return out
}

export function resample(buffer: AudioBuffer, ratio: number) {
  const length = Math.max(1, Math.floor(buffer.length / ratio))
  const out = new OfflineAudioContext(buffer.numberOfChannels, length, buffer.sampleRate).createBuffer(buffer.numberOfChannels, length, buffer.sampleRate)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = channelData(buffer, ch)
    const dest = out.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      const pos = i * ratio
      const left = Math.floor(pos)
      const frac = pos - left
      const a = src[left]
      const b = src[Math.min(src.length - 1, left + 1)]
      dest[i] = a + (b - a) * frac
    }
  }
  return out
}

export function timeStretch(buffer: AudioBuffer, factor: number) {
  const target = Math.max(1, Math.round(buffer.length * factor))
  const out = new OfflineAudioContext(buffer.numberOfChannels, target, buffer.sampleRate).createBuffer(buffer.numberOfChannels, target, buffer.sampleRate)
  const window = 1024
  const hopOut = 256
  const hopIn = hopOut / factor
  const search = 192
  const overlap = window - hopOut
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = channelData(buffer, ch)
    const dest = out.getChannelData(ch)
    const weight = new Float32Array(target)
    let expected = 0
    let previous = 0
    for (let outPos = 0; outPos < target; outPos += hopOut) {
      let start = Math.round(expected)
      if (outPos > 0) {
        let best = -Infinity
        const from = Math.max(0, Math.round(expected) - search)
        const to = Math.min(src.length - overlap - 1, Math.round(expected) + search)
        for (let candidate = from; candidate <= to; candidate++) {
          let score = 0
          for (let i = 0; i < overlap; i += 2) {
            score += dest[outPos + i] * src[candidate + i]
          }
          if (score > best) {
            best = score
            start = candidate
          }
        }
      }
      start = Math.max(0, Math.min(src.length - 1, start))
      for (let i = 0; i < window && outPos + i < target && start + i < src.length; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / window)
        dest[outPos + i] += src[start + i] * w
        weight[outPos + i] += w
      }
      previous = start
      expected += hopIn
    }
    void previous
    for (let i = 0; i < target; i++) if (weight[i] > 0) dest[i] /= weight[i]
  }
  return out
}

export function changePitch(buffer: AudioBuffer, ratio: number) {
  const stretched = timeStretch(buffer, ratio)
  return resample(stretched, stretched.length / buffer.length)
}

export function normalizePeak(buffer: AudioBuffer, target = 0.95) {
  let peak = 0
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = channelData(buffer, ch)
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]))
  }
  const gain = peak ? target / peak : 1
  const out = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate).createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = channelData(buffer, ch)
    const dest = out.getChannelData(ch)
    for (let i = 0; i < src.length; i++) dest[i] = src[i] * gain
  }
  return out
}

export function removeSilence(buffer: AudioBuffer, threshold = 0.02, minSilence = 0.18) {
  const mono = mixToMono(buffer)
  const data = mono.getChannelData(0)
  const minSamples = Math.max(1, Math.floor(buffer.sampleRate * minSilence))
  const drop = new Uint8Array(buffer.length)
  let start = -1
  const close = (end: number) => {
    if (start >= 0 && end - start >= minSamples) drop.fill(1, start, end)
    start = -1
  }
  for (let i = 0; i < data.length; i++) {
    if (Math.abs(data[i]) < threshold) {
      if (start < 0) start = i
    } else close(i)
  }
  close(data.length)
  const keep: number[] = []
  for (let i = 0; i < buffer.length; i++) if (!drop[i]) keep.push(i)
  const length = Math.max(1, keep.length)
  const out = new OfflineAudioContext(buffer.numberOfChannels, length, buffer.sampleRate).createBuffer(buffer.numberOfChannels, length, buffer.sampleRate)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = channelData(buffer, ch)
    const dest = out.getChannelData(ch)
    keep.forEach((index, i) => { dest[i] = src[index] })
  }
  return out
}

export function concatAudio(buffers: AudioBuffer[]) {
  const channels = Math.max(...buffers.map((b) => b.numberOfChannels))
  const rate = buffers[0].sampleRate
  const length = buffers.reduce((sum, b) => sum + b.length, 0)
  const out = new OfflineAudioContext(channels, length, rate).createBuffer(channels, length, rate)
  let offset = 0
  for (const buffer of buffers) {
    for (let ch = 0; ch < channels; ch++) {
      out.getChannelData(ch).set(channelData(buffer, ch), offset)
    }
    offset += buffer.length
  }
  return out
}

export function applyGain(buffer: AudioBuffer, gain: number) {
  const out = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate).createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = channelData(buffer, ch)
    const dest = out.getChannelData(ch)
    for (let i = 0; i < src.length; i++) dest[i] = src[i] * gain
  }
  return out
}

export function fadeAudio(buffer: AudioBuffer) {
  const out = applyGain(buffer, 1)
  const fade = Math.max(1, Math.floor(buffer.sampleRate * 0.4))
  for (let ch = 0; ch < out.numberOfChannels; ch++) {
    const dest = out.getChannelData(ch)
    for (let i = 0; i < dest.length; i++) dest[i] *= Math.min(1, i / fade, (dest.length - i) / fade)
  }
  return out
}

export function spectrogramCanvas(buffer: AudioBuffer) {
  const data = mixToMono(buffer).getChannelData(0)
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 120
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#102426'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const bins = 32
  const window = Math.max(32, Math.floor(data.length / canvas.width))
  for (let x = 0; x < canvas.width; x++) {
    const start = Math.min(data.length - 1, x * window)
    for (let bin = 0; bin < bins; bin++) {
      let re = 0
      let im = 0
      for (let n = 0; n < window && start + n < data.length; n++) {
        const angle = (2 * Math.PI * bin * n) / window
        re += data[start + n] * Math.cos(angle)
        im -= data[start + n] * Math.sin(angle)
      }
      const mag = Math.min(1, Math.hypot(re, im) / window)
      ctx.fillStyle = `rgb(${Math.round(40 + mag * 200)}, ${Math.round(80 + mag * 120)}, ${Math.round(70 + mag * 40)})`
      const h = canvas.height / bins
      ctx.fillRect(x, canvas.height - (bin + 1) * h, 1, h)
    }
  }
  return canvas
}

export function processAudio(buffer: AudioBuffer, mode: AudioMode) {
  if (mode === 'mono' || mode === 'stereo-to-mono') return mixToMono(buffer)
  if (mode === 'normalize' || mode === 'normalize-audio') return normalizePeak(buffer)
  if (mode === 'silence' || mode === 'remove-silence') return removeSilence(buffer)
  if (mode === 'speed') return resample(buffer, 1.25)
  if (mode === 'tempo') return timeStretch(buffer, 1 / 1.5)
  if (mode === 'pitch') return changePitch(buffer, 1.25)
  if (mode === 'volume' || mode === 'joiner' || mode === 'audio-joiner') return applyGain(buffer, mode === 'volume' ? 1.4 : 1)
  if (mode === 'fade') return fadeAudio(buffer)
  return applyGain(buffer, 1)
}
