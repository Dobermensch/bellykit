const enc = new TextEncoder()
const dec = new TextDecoder()

export function randomBytes(n: number) {
  const buf = new Uint8Array(n)
  crypto.getRandomValues(buf)
  return buf
}

function asBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

export function toBase64(bytes: Uint8Array) {
  let s = ''
  bytes.forEach((b) => {
    s += String.fromCharCode(b)
  })
  return btoa(s)
}

export function fromBase64(text: string) {
  const bin = atob(text)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function toBase64Url(bytes: Uint8Array) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function fromBase64Url(text: string) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return fromBase64(padded)
}

async function deriveKey(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', asBuffer(enc.encode(password)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: asBuffer(salt), iterations: 120000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptBytes(data: Uint8Array, password: string) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await deriveKey(password, salt)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, asBuffer(data)))
  const out = new Uint8Array(4 + salt.length + iv.length + cipher.length)
  out.set([0x42, 0x4b, 0x31, 0x00], 0) // BK1
  out.set(salt, 4)
  out.set(iv, 20)
  out.set(cipher, 32)
  return out
}

export async function decryptBytes(payload: Uint8Array, password: string) {
  if (payload.length < 33 || payload[0] !== 0x42 || payload[1] !== 0x4b) throw new Error('Not a Bellykit encrypted file')
  const salt = payload.slice(4, 20)
  const iv = payload.slice(20, 32)
  const cipher = payload.slice(32)
  const key = await deriveKey(password, salt)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, asBuffer(cipher)))
}

export async function encryptText(plain: string, password: string) {
  const bytes = await encryptBytes(enc.encode(plain), password)
  return toBase64(bytes)
}

export async function decryptText(cipher: string, password: string) {
  const bytes = await decryptBytes(fromBase64(cipher.trim()), password)
  return dec.decode(bytes)
}

export function pemWrap(label: string, der: ArrayBuffer) {
  const b64 = toBase64(new Uint8Array(der)).replace(/(.{64})/g, '$1\n')
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----`
}
