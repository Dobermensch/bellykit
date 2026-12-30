export async function sha(algo: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512', data: BufferSource) {
  const buf = await crypto.subtle.digest(algo, data)
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function md5(bytes: Uint8Array) {
  const originalLength = bytes.length
  const bitLen = originalLength * 8
  const withOne = originalLength + 1
  const padLen = (withOne % 64 < 56 ? 56 : 120) - (withOne % 64)
  const total = withOne + padLen + 8
  const msg = new Uint8Array(total)
  msg.set(bytes)
  msg[originalLength] = 0x80
  const view = new DataView(msg.buffer)
  view.setUint32(total - 8, bitLen >>> 0, true)
  view.setUint32(total - 4, Math.floor(bitLen / 0x100000000), true)

  let a = 0x67452301
  let b = 0xefcdab89
  let c = 0x98badcfe
  let d = 0x10325476
  const K = new Uint32Array(64)
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32)
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]

  const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n))

  for (let offset = 0; offset < total; offset += 64) {
    const M = new Uint32Array(16)
    for (let i = 0; i < 16; i++) M[i] = view.getUint32(offset + i * 4, true)
    let A = a
    let B = b
    let C = c
    let D = d
    for (let i = 0; i < 64; i++) {
      let F = 0
      let g = 0
      if (i < 16) {
        F = (B & C) | (~B & D)
        g = i
      } else if (i < 32) {
        F = (D & B) | (~D & C)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        F = B ^ C ^ D
        g = (3 * i + 5) % 16
      } else {
        F = C ^ (B | ~D)
        g = (7 * i) % 16
      }
      const tmp = D
      D = C
      C = B
      const sum = (A + F + K[i] + M[g]) >>> 0
      B = (B + rotl(sum, S[(Math.floor(i / 16) * 4) + (i % 4)])) >>> 0
      A = tmp
    }
    a = (a + A) >>> 0
    b = (b + B) >>> 0
    c = (c + C) >>> 0
    d = (d + D) >>> 0
  }
  const out = new Uint8Array(16)
  const ov = new DataView(out.buffer)
  ov.setUint32(0, a, true)
  ov.setUint32(4, b, true)
  ov.setUint32(8, c, true)
  ov.setUint32(12, d, true)
  return [...out].map((x) => x.toString(16).padStart(2, '0')).join('')
}
