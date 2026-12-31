const PAD = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
])

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function md5(bytes: Uint8Array) {
  const original = bytes.length
  const bitLen = original * 8
  const paddedLen = (((original + 8) >> 6) + 1) << 6
  const buf = new Uint8Array(paddedLen)
  buf.set(bytes)
  buf[original] = 0x80
  const view = new DataView(buf.buffer)
  view.setUint32(paddedLen - 8, bitLen >>> 0, true)
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true)
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476
  const rot = (x: number, n: number) => (x << n) | (x >>> (32 - n))
  for (let i = 0; i < paddedLen; i += 64) {
    const w = new Uint32Array(16)
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, true)
    let aa = a, bb = b, cc = c, dd = d
    const step = (f: number, x: number, y: number, wk: number, s: number, t: number) => {
      const n = (x + f + wk + t) >>> 0
      return (y + rot(n, s)) >>> 0
    }
    for (let j = 0; j < 64; j++) {
      let f: number, g: number
      if (j < 16) { f = (bb & cc) | (~bb & dd); g = j }
      else if (j < 32) { f = (dd & bb) | (~dd & cc); g = (5 * j + 1) % 16 }
      else if (j < 48) { f = bb ^ cc ^ dd; g = (3 * j + 5) % 16 }
      else { f = cc ^ (bb | ~dd); g = (7 * j) % 16 }
      const next = step(f, aa, bb, w[g], [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21][Math.floor(j / 16) * 4 + (j % 4)], Math.floor(Math.abs(Math.sin(j + 1)) * 2 ** 32))
      aa = dd; dd = cc; cc = bb; bb = next
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0
  }
  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a, true); outView.setUint32(4, b, true); outView.setUint32(8, c, true); outView.setUint32(12, d, true)
  return out
}

function rc4(key: Uint8Array, data: Uint8Array) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i)
  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255
    ;[s[i], s[j]] = [s[j], s[i]]
  }
  const out = new Uint8Array(data.length)
  let i = 0
  j = 0
  for (let n = 0; n < data.length; n++) {
    i = (i + 1) & 255
    j = (j + s[i]) & 255
    ;[s[i], s[j]] = [s[j], s[i]]
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255]
  }
  return out
}

function aesBlock(key: Uint8Array, input: Uint8Array, decrypt: boolean) {
  const sbox = AES_SBOX
  const inv = AES_INV
  const expanded = expandAes(key)
  const state = Uint8Array.from(input)
  const rounds = key.length === 16 ? 10 : 14
  if (!decrypt) {
    addRound(state, expanded, 0)
    for (let round = 1; round < rounds; round++) {
      subBytes(state, sbox); shiftRows(state); mixColumns(state); addRound(state, expanded, round)
    }
    subBytes(state, sbox); shiftRows(state); addRound(state, expanded, rounds)
  } else {
    addRound(state, expanded, rounds)
    for (let round = rounds - 1; round > 0; round--) {
      invShift(state); subBytes(state, inv); addRound(state, expanded, round); invMix(state)
    }
    invShift(state); subBytes(state, inv); addRound(state, expanded, 0)
  }
  return state
}

function aesCbcRaw(key: Uint8Array, iv: Uint8Array, data: Uint8Array, decrypt: boolean) {
  const out = new Uint8Array(data.length)
  let prev = iv
  for (let i = 0; i < data.length; i += 16) {
    const block = data.subarray(i, i + 16)
    if (decrypt) {
      const plain = aesBlock(key, block, true)
      for (let j = 0; j < 16; j++) out[i + j] = plain[j] ^ prev[j]
      prev = block
    } else {
      const mixed = Uint8Array.from(block, (b, j) => b ^ prev[j])
      const enc = aesBlock(key, mixed, false)
      out.set(enc, i)
      prev = enc
    }
  }
  return out
}

const AES_SBOX = Uint8Array.from([
  99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22,
])
const AES_INV = Uint8Array.from(AES_SBOX.map((_, i) => AES_SBOX.indexOf(i)))

function expandAes(key: Uint8Array) {
  const rounds = key.length === 16 ? 10 : 14
  const out = new Uint8Array(16 * (rounds + 1))
  out.set(key)
  let rcon = 1
  for (let i = key.length; i < out.length; i += 4) {
    let t = out.slice(i - 4, i)
    if (i % key.length === 0) {
      t = Uint8Array.from([AES_SBOX[t[1]] ^ rcon, AES_SBOX[t[2]], AES_SBOX[t[3]], AES_SBOX[t[0]]])
      rcon = xtime(rcon)
    } else if (key.length === 32 && i % key.length === 16) {
      t = Uint8Array.from(t, (b) => AES_SBOX[b])
    }
    for (let j = 0; j < 4; j++) out[i + j] = out[i - key.length + j] ^ t[j]
  }
  return out
}
function xtime(x: number) { return ((x << 1) ^ ((x & 0x80) ? 0x1b : 0)) & 255 }
function addRound(state: Uint8Array, expanded: Uint8Array, round: number) { for (let i = 0; i < 16; i++) state[i] ^= expanded[round * 16 + i] }
function subBytes(state: Uint8Array, box: Uint8Array) { for (let i = 0; i < 16; i++) state[i] = box[state[i]] }
function shiftRows(state: Uint8Array) {
  const s = Uint8Array.from(state)
  state[1] = s[5]; state[5] = s[9]; state[9] = s[13]; state[13] = s[1]
  state[2] = s[10]; state[6] = s[14]; state[10] = s[2]; state[14] = s[6]
  state[3] = s[15]; state[7] = s[3]; state[11] = s[7]; state[15] = s[11]
}
function invShift(state: Uint8Array) {
  const s = Uint8Array.from(state)
  state[1] = s[13]; state[5] = s[1]; state[9] = s[5]; state[13] = s[9]
  state[2] = s[10]; state[6] = s[14]; state[10] = s[2]; state[14] = s[6]
  state[3] = s[7]; state[7] = s[11]; state[11] = s[15]; state[15] = s[3]
}
function mixColumns(state: Uint8Array) {
  for (let c = 0; c < 4; c++) {
    const i = c * 4
    const a = state.slice(i, i + 4)
    state[i] = xtime(a[0]) ^ xtime(a[1]) ^ a[1] ^ a[2] ^ a[3]
    state[i + 1] = a[0] ^ xtime(a[1]) ^ xtime(a[2]) ^ a[2] ^ a[3]
    state[i + 2] = a[0] ^ a[1] ^ xtime(a[2]) ^ xtime(a[3]) ^ a[3]
    state[i + 3] = xtime(a[0]) ^ a[0] ^ a[1] ^ a[2] ^ xtime(a[3])
  }
}
function invMix(state: Uint8Array) {
  const mul = (a: number, b: number) => { let r = 0; while (b) { if (b & 1) r ^= a; a = xtime(a); b >>= 1 } return r }
  for (let c = 0; c < 4; c++) {
    const i = c * 4
    const a = state.slice(i, i + 4)
    state[i] = mul(a[0], 14) ^ mul(a[1], 11) ^ mul(a[2], 13) ^ mul(a[3], 9)
    state[i + 1] = mul(a[0], 9) ^ mul(a[1], 14) ^ mul(a[2], 11) ^ mul(a[3], 13)
    state[i + 2] = mul(a[0], 13) ^ mul(a[1], 9) ^ mul(a[2], 14) ^ mul(a[3], 11)
    state[i + 3] = mul(a[0], 11) ^ mul(a[1], 13) ^ mul(a[2], 9) ^ mul(a[3], 14)
  }
}

async function sha(name: 'SHA-256' | 'SHA-384' | 'SHA-512', data: Uint8Array) {
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  return new Uint8Array(await crypto.subtle.digest(name, copy))
}

function padPassword(password: string) {
  const raw = new TextEncoder().encode(password)
  const out = new Uint8Array(32)
  out.set(raw.subarray(0, 32))
  if (raw.length < 32) out.set(PAD.subarray(0, 32 - raw.length), raw.length)
  return out
}

function asBytes(value: string) {
  return Uint8Array.from(value, (ch) => ch.charCodeAt(0))
}

function latin1(bytes: Uint8Array) {
  return Array.from(bytes, (b) => String.fromCharCode(b)).join('')
}

type PdfObject = { num: number; gen: number; body: string; stream?: Uint8Array }

function parseObjects(text: string, bytes: Uint8Array) {
  const objects: PdfObject[] = []
  const re = /(\d+)\s+(\d+)\s+obj/g
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const start = match.index + match[0].length
    const end = text.indexOf('endobj', start)
    const body = text.slice(start, end)
    const streamAt = body.indexOf('stream')
    let stream: Uint8Array | undefined
    if (streamAt >= 0) {
      const length = Number(/\/Length\s+(\d+)/.exec(body)?.[1] ?? 0)
      let dataStart = match.index + match[0].length + streamAt + 6
      if (bytes[dataStart] === 13) dataStart++
      if (bytes[dataStart] === 10) dataStart++
      stream = bytes.subarray(dataStart, dataStart + length)
    }
    objects.push({ num: Number(match[1]), gen: Number(match[2]), body, stream })
  }
  return objects
}

function trailerText(text: string) {
  const at = text.lastIndexOf('trailer')
  if (at >= 0) return text.slice(at)
  const xref = text.lastIndexOf('/Type /XRef')
  return xref >= 0 ? text.slice(Math.max(0, xref - 200)) : text.slice(-2000)
}

function dictBytes(source: string, key: string) {
  const hex = new RegExp(`/${key}\\s*<([0-9A-Fa-f]+)>`).exec(source)
  if (hex) return Uint8Array.from(hex[1].match(/../g) ?? [], (pair) => parseInt(pair, 16))
  const literal = new RegExp(`/${key}\\s*\\((?:\\\\.|[^\\\\)])*\\)`).exec(source)
  if (!literal) return null
  const inner = literal[0].slice(literal[0].indexOf('(') + 1, -1)
  const out: number[] = []
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] !== '\\') { out.push(inner.charCodeAt(i)); continue }
    const next = inner[++i]
    const map: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 }
    if (next in map) out.push(map[next])
    else if (/[0-7]/.test(next)) {
      let oct = next
      while (oct.length < 3 && /[0-7]/.test(inner[i + 1] ?? '')) oct += inner[++i]
      out.push(parseInt(oct, 8))
    } else out.push(next.charCodeAt(0))
  }
  return Uint8Array.from(out)
}

function dictNumber(source: string, key: string) {
  const match = new RegExp(`/${key}\\s+(-?\\d+)`).exec(source)
  return match ? Number(match[1]) : 0
}

function topLevelNumber(source: string, key: string) {
  let flat = source
  let previous = ''
  while (flat !== previous) {
    previous = flat
    flat = flat.replace(/<<[^<>]*>>/g, ' ')
  }
  return dictNumber(flat, key)
}

function fileId(text: string) {
  const match = /\/ID\s*\[\s*<([0-9A-Fa-f]+)>/.exec(text)
  if (!match) return new Uint8Array()
  return Uint8Array.from(match[1].match(/../g) ?? [], (pair) => parseInt(pair, 16))
}

function encryptionKey(password: string, revision: number, owner: Uint8Array, permissions: number, id: Uint8Array, length: number) {
  const p = new Uint8Array(4)
  new DataView(p.buffer).setInt32(0, permissions, true)
  let key = md5(concat([padPassword(password), owner, p, id]))
  const size = revision === 2 ? 5 : length
  if (revision >= 3) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, size))
  return key.subarray(0, size)
}

function objectKey(fileKey: Uint8Array, num: number, gen: number, aes: boolean) {
  const extra = Uint8Array.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255])
  const salt = aes ? Uint8Array.from([0x73, 0x41, 0x6c, 0x54]) : new Uint8Array()
  return md5(concat([fileKey, extra, salt])).subarray(0, Math.min(fileKey.length + 5, 16))
}

async function cryptBytes(data: Uint8Array, key: Uint8Array, aes: boolean, decrypt: boolean) {
  if (!aes) return rc4(key, data)
  if (decrypt) {
    const iv = data.subarray(0, 16)
    const plain = aesCbcRaw(key, iv, data.subarray(16), true)
    const pad = plain[plain.length - 1]
    return pad > 0 && pad <= 16 ? plain.subarray(0, plain.length - pad) : plain
  }
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const pad = 16 - (data.length % 16)
  const padded = new Uint8Array(data.length + pad)
  padded.set(data)
  padded.fill(pad, data.length)
  return concat([iv, aesCbcRaw(key, iv, padded, false)])
}

async function hashR6(password: Uint8Array, salt: Uint8Array, userKey: Uint8Array) {
  let k = await sha('SHA-256', concat([password, salt, userKey]))
  let round = 0
  let last = new Uint8Array()
  while (round < 64 || last[last.length - 1] > round - 32) {
    const block = concat([password, k, userKey])
    const repeated = concat(Array.from({ length: 64 }, () => block))
    last = aesCbcRaw(k.subarray(0, 16), k.subarray(16, 32), repeated, false)
    const mod = (last[0] + last[1] + last[2] + last[3] + last[4] + last[5] + last[6] + last[7] + last[8] + last[9] + last[10] + last[11] + last[12] + last[13] + last[14] + last[15]) % 3
    k = await sha(mod === 0 ? 'SHA-256' : mod === 1 ? 'SHA-384' : 'SHA-512', last)
    round++
  }
  return k.subarray(0, 32)
}

async function expandObjects(objects: PdfObject[]) {
  const expanded: PdfObject[] = []
  for (const obj of objects) {
    if (!/\/Type\s*\/ObjStm/.test(obj.body) || !obj.stream) {
      expanded.push(obj)
      continue
    }
    const data = /\/FlateDecode/.test(obj.body) ? await inflate(obj.stream) : obj.stream
    const count = dictNumber(obj.body, 'N')
    const first = dictNumber(obj.body, 'First')
    const header = latin1(data.subarray(0, first)).trim().split(/\s+/).map(Number)
    for (let i = 0; i < count; i++) {
      const num = header[i * 2]
      const start = first + header[i * 2 + 1]
      const end = i + 1 < count ? first + header[i * 2 + 3] : data.length
      expanded.push({ num, gen: 0, body: latin1(data.subarray(start, end)) })
    }
  }
  return expanded
}

async function inflate(bytes: Uint8Array) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const inflater = new DecompressionStream('deflate')
  const read = new Response(inflater.readable).arrayBuffer()
  const writer = inflater.writable.getWriter()
  await writer.write(copy)
  await writer.close()
  return new Uint8Array(await read)
}

function pdfString(bytes: Uint8Array) {
  return `<${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}>`
}

export async function decryptPdf(bytes: Uint8Array, password: string) {
  const text = latin1(bytes)
  if (!text.includes('/Encrypt')) return bytes
  const trailer = trailerText(text)
  const encryptRef = /\/Encrypt\s+(\d+)\s+(\d+)\s+R/.exec(trailer)
  const objects = parseObjects(text, bytes)
  const encryptObj = objects.find((obj) => obj.num === Number(encryptRef?.[1]))
  if (!encryptObj) throw new Error('Encrypted PDF is missing its encryption dictionary')
  const revision = topLevelNumber(encryptObj.body, 'R')
  const permissions = topLevelNumber(encryptObj.body, 'P')
  const length = (topLevelNumber(encryptObj.body, 'Length') || 40) / 8
  const owner = dictBytes(encryptObj.body, 'O')
  const user = dictBytes(encryptObj.body, 'U')
  if (!owner || !user) throw new Error('Encrypted PDF is missing password hashes')
  const id = fileId(text) 
  const aes = /\/AESV2|\/AESV3/.test(encryptObj.body) || revision >= 4
  let fileKey: Uint8Array
  if (revision >= 5) {
    const passwordBytes = new TextEncoder().encode(password)
    const hash = await hashR6(passwordBytes, user.subarray(32, 40), new Uint8Array())
    if (latin1(hash) !== latin1(user.subarray(0, 32))) throw new Error('Wrong PDF password')
    const intermediate = await hashR6(passwordBytes, user.subarray(40, 48), new Uint8Array())
    const ue = dictBytes(encryptObj.body, 'UE')
    if (!ue) throw new Error('Encrypted PDF is missing its file key')
    fileKey = aesCbcRaw(intermediate, new Uint8Array(16), ue, true)
  } else {
    fileKey = encryptionKey(password, revision, owner, permissions, id, length)
    const check = revision === 2 ? rc4(fileKey, PAD) : (() => {
      let value = rc4(fileKey, md5(concat([PAD, id])))
      for (let i = 1; i <= 19; i++) value = rc4(fileKey.map((b) => b ^ i), value)
      return value
    })()
    if (latin1(check.subarray(0, revision === 2 ? 32 : 16)) !== latin1(user.subarray(0, revision === 2 ? 32 : 16))) {
      throw new Error('Wrong PDF password')
    }
  }
  const decrypted: PdfObject[] = []
  for (const obj of objects) {
    if (obj.num === encryptObj.num) continue
    const key = revision >= 5 ? fileKey : objectKey(fileKey, obj.num, obj.gen, aes)
    let stream = obj.stream
    if (stream) stream = await cryptBytes(stream, key, aes || revision >= 5, true)
    let body = obj.body
    if (stream) {
      const streamAt = body.indexOf('stream')
      body = body.slice(0, streamAt).replace(/\/Length\s+\d+/, `/Length ${stream.length}`)
    }
    decrypted.push({ ...obj, body, stream })
  }
  const expanded: PdfObject[] = []
  for (const obj of decrypted) {
    if (!/\/Type\s*\/ObjStm/.test(obj.body) || !obj.stream) {
      expanded.push(obj)
      continue
    }
    const data = /\/FlateDecode/.test(obj.body) ? await inflate(obj.stream) : obj.stream
    const count = dictNumber(obj.body, 'N')
    const first = dictNumber(obj.body, 'First')
    const header = latin1(data.subarray(0, first)).trim().split(/\s+/).map(Number)
    for (let i = 0; i < count; i++) {
      const num = header[i * 2]
      const start = first + header[i * 2 + 1]
      const end = i + 1 < count ? first + header[i * 2 + 3] : data.length
      expanded.push({ num, gen: 0, body: latin1(data.subarray(start, end)) })
    }
  }
  return writePdf(expanded.filter((obj) => !/\/Type\s*\/XRef/.test(obj.body)), trailer.replace(/\/Encrypt\s+\d+\s+\d+\s+R/, ''))
}

function writePdf(objects: PdfObject[], trailer: string) {
  const chunks: Uint8Array[] = [asBytes('%PDF-1.7\n')]
  const offsets = new Map<number, number>()
  let offset = chunks[0].length
  const sorted = [...objects].sort((a, b) => a.num - b.num)
  for (const obj of sorted) {
    offsets.set(obj.num, offset)
    const head = asBytes(`${obj.num} ${obj.gen} obj\n${obj.body.trim()}\n`)
    chunks.push(head)
    offset += head.length
    if (obj.stream) {
      const start = asBytes('stream\n')
      const end = asBytes('\nendstream\n')
      chunks.push(start, obj.stream, end)
      offset += start.length + obj.stream.length + end.length
    }
    const tail = asBytes('endobj\n')
    chunks.push(tail)
    offset += tail.length
  }
  const xrefAt = offset
  const max = Math.max(...sorted.map((obj) => obj.num), 0)
  let xref = `xref\n0 ${max + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= max; i++) xref += `${String(offsets.get(i) ?? 0).padStart(10, '0')} 00000 n \n`
  const root = /\/Root\s+\d+\s+\d+\s+R/.exec(trailer)?.[0] ?? '/Root 1 0 R'
  const info = /\/Info\s+\d+\s+\d+\s+R/.exec(trailer)?.[0] ?? ''
  const id = /\/ID\s*\[[^\]]+\]/.exec(trailer)?.[0] ?? ''
  const encrypt = /\/Encrypt\s+\d+\s+\d+\s+R/.exec(trailer)?.[0] ?? ''
  xref += `trailer\n<< /Size ${max + 1} ${root} ${info} ${id} ${encrypt} >>\nstartxref\n${xrefAt}\n%%EOF\n`
  chunks.push(asBytes(xref))
  return concat(chunks)
}

export async function encryptPdf(bytes: Uint8Array, password: string, permissions = -4) {
  const text = latin1(bytes)
  const objects = await expandObjects(parseObjects(text, bytes).filter((obj) => !/\/Type\s*\/XRef/.test(obj.body)))
  const id = crypto.getRandomValues(new Uint8Array(16))
  const revision = 4
  const owner = rc4(md5(padPassword(password)).subarray(0, 16), padPassword(password))
  const fileKey = encryptionKey(password, revision, owner, permissions, id, 16)
  let user = rc4(fileKey, md5(concat([PAD, id])))
  for (let i = 1; i <= 19; i++) user = rc4(fileKey.map((b) => b ^ i), user)
  const userPad = new Uint8Array(32)
  userPad.set(user)
  const encrypted: PdfObject[] = []
  for (const obj of objects) {
    const key = objectKey(fileKey, obj.num, obj.gen, true)
    let stream = obj.stream
    if (stream) stream = await cryptBytes(stream, key, true, false)
    let body = obj.body
    if (stream) body = body.slice(0, body.indexOf('stream')).replace(/\/Length\s+\d+/, `/Length ${stream.length}`)
    encrypted.push({ ...obj, body, stream })
  }
  const encryptNum = Math.max(...encrypted.map((obj) => obj.num), 0) + 1
  encrypted.push({
    num: encryptNum,
    gen: 0,
    body: `<< /Filter /Standard /V 4 /R 4 /Length 128 /P ${permissions} /O ${pdfString(owner)} /U ${pdfString(userPad)} /CF << /StdCF << /CFM /AESV2 /Length 16 >> >> /StmF /StdCF /StrF /StdCF >>`,
  })
  const root = /\/Root\s+\d+\s+\d+\s+R/.exec(text)?.[0] ?? '/Root 1 0 R'
  return writePdf(encrypted, `trailer << ${root} /Encrypt ${encryptNum} 0 R /ID [${pdfString(id)} ${pdfString(id)}] >>`)
}

export function permissionFlags(opts: { print?: boolean; modify?: boolean; copy?: boolean }) {
  let flags = -4
  if (opts.print === false) flags &= ~4 & ~2048
  if (opts.modify === false) flags &= ~8
  if (opts.copy === false) flags &= ~16
  return flags
}
