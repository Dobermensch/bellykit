import { toBase64 } from './crypto'

function u32(n: number) {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, n)
  return out
}

function mpint(bytes: Uint8Array) {
  let start = 0
  while (start < bytes.length - 1 && bytes[start] === 0) start++
  let body = bytes.subarray(start)
  if (body[0] & 0x80) {
    const padded = new Uint8Array(body.length + 1)
    padded.set(body, 1)
    body = padded
  }
  return sshBytes(body)
}

function sshBytes(bytes: Uint8Array) {
  const out = new Uint8Array(4 + bytes.length)
  out.set(u32(bytes.length), 0)
  out.set(bytes, 4)
  return out
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function wrapOpenSshPrivate(blob: Uint8Array) {
  const body = toBase64(blob).replace(/(.{70})/g, '$1\n')
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${body}\n-----END OPENSSH PRIVATE KEY-----`
}

export async function generateOpenSshKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const secret = Uint8Array.from(atob(jwk.d!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  const type = new TextEncoder().encode('ecdsa-sha2-nistp256')
  const curve = new TextEncoder().encode('nistp256')
  const publicBlob = concat([sshBytes(type), sshBytes(curve), sshBytes(raw)])
  const comment = new TextEncoder().encode('bellykit')
  const check = crypto.getRandomValues(new Uint8Array(4))
  const privateSection = concat([
    check,
    check,
    sshBytes(type),
    sshBytes(curve),
    sshBytes(raw),
    mpint(secret),
    sshBytes(comment),
  ])
  const padded = new Uint8Array(Math.ceil(privateSection.length / 8) * 8)
  padded.set(privateSection)
  for (let i = privateSection.length; i < padded.length; i++) padded[i] = i - privateSection.length + 1
  const cipher = new TextEncoder().encode('none')
  const kdf = new TextEncoder().encode('none')
  const container = concat([
    new TextEncoder().encode('openssh-key-v1\0'),
    sshBytes(cipher),
    sshBytes(kdf),
    sshBytes(new Uint8Array()),
    u32(1),
    sshBytes(publicBlob),
    sshBytes(padded),
  ])
  return {
    publicKey: `ecdsa-sha2-nistp256 ${toBase64(publicBlob)} bellykit`,
    privateKey: wrapOpenSshPrivate(container),
  }
}
