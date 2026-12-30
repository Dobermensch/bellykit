export function encodeWav(buffer: AudioBuffer) {
  const channels = buffer.numberOfChannels
  const rate = buffer.sampleRate
  const length = buffer.length
  const bytes = new ArrayBuffer(44 + length * channels * 2)
  const view = new DataView(bytes)
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + length * channels * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, length * channels * 2, true)
  let offset = 44
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([bytes], { type: 'audio/wav' })
}

export async function decodeAudio(file: Blob) {
  const ctx = new AudioContext()
  const buf = await ctx.decodeAudioData(await file.arrayBuffer())
  await ctx.close()
  return buf
}

export function makeToneBuffer(freq: number, seconds: number, type: OscillatorType = 'sine', rate = 44100) {
  const ctx = new OfflineAudioContext(1, Math.floor(seconds * rate), rate)
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.value = 0.2
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start()
  osc.stop(seconds)
  return ctx.startRendering()
}

export function makeNoiseBuffer(seconds: number, rate = 44100) {
  const ctx = new OfflineAudioContext(1, Math.floor(seconds * rate), rate)
  const buffer = ctx.createBuffer(1, Math.floor(seconds * rate), rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return Promise.resolve(buffer)
}
