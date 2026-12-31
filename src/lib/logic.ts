import { csvToObjects, objectsToCsv, parseCsv, toCsv } from './csv'
import { contrastRatio, hexToRgb, hslToRgb, rgbToHex, rgbToHsl } from './color'
import { fromBase64Url } from './crypto'

export function formatJson(input: string, space = 2) {
  return JSON.stringify(JSON.parse(input), null, space)
}

export function minifyJson(input: string) {
  return JSON.stringify(JSON.parse(input))
}

export function validateJson(input: string) {
  try {
    JSON.parse(input)
    return 'Valid JSON'
  } catch (err) {
    return err instanceof Error ? err.message : 'Invalid JSON'
  }
}

export function jsonToCsv(input: string) {
  const data = JSON.parse(input)
  const rows = Array.isArray(data) ? data : [data]
  return objectsToCsv(rows as Record<string, unknown>[])
}

export function csvToJson(input: string, delimiter = ',') {
  return JSON.stringify(csvToObjects(input, delimiter), null, 2)
}

export function flattenJson(value: unknown, prefix = '', out: Record<string, unknown> = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      flattenJson(v, prefix ? `${prefix}.${k}` : k, out)
    }
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => flattenJson(v, `${prefix}[${i}]`, out))
  } else {
    out[prefix] = value
  }
  return out
}

export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    )
  }
  return value
}

export function jsonDiff(a: string, b: string) {
  const left = flattenJson(JSON.parse(a))
  const right = flattenJson(JSON.parse(b))
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  const lines: string[] = []
  for (const key of [...keys].sort()) {
    if (!(key in left)) lines.push(`+ ${key}: ${JSON.stringify(right[key])}`)
    else if (!(key in right)) lines.push(`- ${key}: ${JSON.stringify(left[key])}`)
    else if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) {
      lines.push(`~ ${key}: ${JSON.stringify(left[key])} → ${JSON.stringify(right[key])}`)
    }
  }
  return lines.join('\n') || 'No differences'
}

export function jsonToTypescript(input: string, name = 'Root') {
  const value = JSON.parse(input)
  const lines: string[] = []
  const emit = (n: string, v: unknown) => {
    if (Array.isArray(v)) {
      const inner = v[0] === undefined ? 'unknown' : typeName(v[0])
      if (v[0] && typeof v[0] === 'object') emit(n.replace(/s$/, '') || 'Item', v[0])
      return `${inner}[]`
    }
    if (v && typeof v === 'object') {
      const fields = Object.entries(v as Record<string, unknown>).map(([k, val]) => `  ${JSON.stringify(k)}: ${emit(pascal(k), val)};`)
      lines.push(`export interface ${n} {\n${fields.join('\n')}\n}`)
      return n
    }
    return typeName(v)
  }
  const root = emit(name, value)
  return lines.length ? lines.reverse().join('\n\n') : `export type ${name} = ${root}`
}

function typeName(v: unknown) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'unknown[]'
  return typeof v === 'object' ? 'Record<string, unknown>' : typeof v
}

function pascal(s: string) {
  return s.replace(/(^\w|[-_ ]\w)/g, (m) => m.replace(/[-_ ]/, '').toUpperCase())
}

export function wordStats(text: string) {
  const trimmed = text.trim()
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  const chars = text.length
  const charsNoSpace = text.replace(/\s/g, '').length
  const sentences = trimmed ? trimmed.split(/[.!?]+/).filter(Boolean).length : 0
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter(Boolean).length : 0
  const minutes = words / 200
  return { words, chars, charsNoSpace, sentences, paragraphs, minutes }
}

export function toTitleCase(text: string) {
  return text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

export function toSentenceCase(text: string) {
  return text.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (c) => c.toUpperCase())
}

export function slugify(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
}

export function wordsOf(text: string) {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
}

export function camelCase(text: string) {
  const w = wordsOf(text)
  return w.map((p, i) => (i === 0 ? p.toLowerCase() : p[0].toUpperCase() + p.slice(1).toLowerCase())).join('')
}

export function snakeCase(text: string) {
  return wordsOf(text).map((p) => p.toLowerCase()).join('_')
}

export function kebabCase(text: string) {
  return wordsOf(text).map((p) => p.toLowerCase()).join('-')
}

export function uniqueLines(text: string) {
  const seen = new Set<string>()
  return text.split('\n').filter((line) => (seen.has(line) ? false : (seen.add(line), true))).join('\n')
}

export function sortLines(text: string, mode: 'alpha' | 'length' = 'alpha') {
  const lines = text.split('\n')
  lines.sort((a, b) => (mode === 'length' ? a.length - b.length : a.localeCompare(b)))
  return lines.join('\n')
}

export function extractUrls(text: string) {
  return [...text.matchAll(/https?:\/\/[^\s)]+/g)].map((m) => m[0]).join('\n')
}

export function extractEmails(text: string) {
  return [...new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])].join('\n')
}

export function extractHashtags(text: string) {
  return [...new Set(text.match(/#[\p{L}0-9_]+/gu) ?? [])].join('\n')
}

export function stripHtml(text: string) {
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

export function rot13(text: string) {
  return text.replace(/[A-Za-z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base)
  })
}

const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', '0': '-----', '1': '.----', '2': '..---',
  '3': '...--', '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
}

export function toMorse(text: string) {
  return text.toUpperCase().split('').map((c) => (c === ' ' ? '/' : MORSE[c] ?? '')).filter(Boolean).join(' ')
}

export function fromMorse(text: string) {
  const rev = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]))
  return text.split(' ').map((c) => (c === '/' ? ' ' : rev[c] ?? '')).join('')
}

export function toBase64Utf8(text: string) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)))
}

export function fromBase64Utf8(text: string) {
  const bin = atob(text.trim())
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export function encodeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function decodeHtml(text: string) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

export function textToHex(text: string) {
  return [...new TextEncoder().encode(text)].map((b) => b.toString(16).padStart(2, '0')).join(' ')
}

export function hexToText(hex: string) {
  const clean = hex.replace(/[^0-9a-f]/gi, '')
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return new TextDecoder().decode(bytes)
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function toBase32(text: string) {
  const bytes = new TextEncoder().encode(text)
  let bits = ''
  bytes.forEach((b) => {
    bits += b.toString(2).padStart(8, '0')
  })
  let out = ''
  for (let i = 0; i < bits.length; i += 5) {
    out += B32[Number.parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
  }
  while (out.length % 8) out += '='
  return out
}

export function fromBase32(text: string) {
  const clean = text.replace(/=+$/g, '').toUpperCase()
  let bits = ''
  for (const ch of clean) {
    const idx = B32.indexOf(ch)
    if (idx < 0) throw new Error('Invalid Base32')
    bits += idx.toString(2).padStart(5, '0')
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2))
  return new TextDecoder().decode(Uint8Array.from(bytes))
}

export function decodeJwt(token: string) {
  const raw = token.trim().replace(/^Bearer\s+/i, '')
  const parts = raw.split('.')
  if (parts.length !== 3) throw new Error('Expected a 3-part JWT')
  const header = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])))
  const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])))
  const times: Record<string, string> = {}
  for (const key of ['iat', 'nbf', 'exp']) {
    if (typeof payload[key] === 'number') times[key] = new Date(payload[key] * 1000).toISOString()
  }
  return { header, payload, times, expired: typeof payload.exp === 'number' ? payload.exp * 1000 < Date.now() : false }
}

export function lineDiff(a: string, b: string) {
  const left = a.split('\n')
  const right = b.split('\n')
  const max = Math.max(left.length, right.length)
  const lines: string[] = []
  for (let i = 0; i < max; i++) {
    if (left[i] === right[i]) lines.push(`  ${left[i] ?? ''}`)
    else {
      if (left[i] !== undefined) lines.push(`- ${left[i]}`)
      if (right[i] !== undefined) lines.push(`+ ${right[i]}`)
    }
  }
  return lines.join('\n')
}

export function formatSql(sql: string) {
  const keywords = ['ORDER BY', 'GROUP BY', 'INSERT INTO', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'JOIN', 'INSERT', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'LIMIT']
  const pattern = new RegExp(`\\b(${keywords.map((k) => k.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi')
  return sql
    .replace(/\s+/g, ' ')
    .trim()
    .replace(pattern, (match) => `\n${match.toUpperCase().replace(/\s+/g, ' ')}`)
    .replace(/^\n/, '')
    .trim()
}

export function formatXml(xml: string) {
  const tokens = xml.replace(/>\s+</g, '><').replace(/</g, '\n<').split('\n').filter(Boolean)
  let indent = 0
  return tokens
    .map((token) => {
      if (/^<\//.test(token)) indent = Math.max(0, indent - 1)
      const line = `${'  '.repeat(indent)}${token}`
      if (/^<[^!?/][^>]*[^/]?>$/.test(token) && !/^<.*<\/.*>$/.test(token)) indent++
      return line
    })
    .join('\n')
}

export function formatCss(css: string) {
  return css
    .replace(/\s+/g, ' ')
    .replace(/\s*{\s*/g, ' {\n  ')
    .replace(/;\s*/g, ';\n  ')
    .replace(/\s*}\s*/g, '\n}\n')
    .trim()
}

export function formatHtml(html: string) {
  return formatXml(html)
}

export function parseUrl(input: string) {
  const url = new URL(input)
  return {
    href: url.href,
    protocol: url.protocol,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    params: Object.fromEntries(url.searchParams.entries()),
  }
}

export function cleanUrl(input: string) {
  const url = new URL(input)
  ;[...url.searchParams.keys()].forEach((key) => {
    if (/^(utm_|fbclid|gclid|mc_|ref$)/i.test(key)) url.searchParams.delete(key)
  })
  return url.toString()
}

export function buildUtm(base: string, source: string, medium: string, campaign: string) {
  const url = new URL(base)
  if (source) url.searchParams.set('utm_source', source)
  if (medium) url.searchParams.set('utm_medium', medium)
  if (campaign) url.searchParams.set('utm_campaign', campaign)
  return url.toString()
}

export function ipv4ToInt(ip: string) {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => p < 0 || p > 255 || !Number.isInteger(p))) throw new Error('Invalid IPv4')
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]
}

export function intToIpv4(n: number) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

export function subnetInfo(cidr: string) {
  const [ip, bitsRaw] = cidr.split('/')
  const bits = Number(bitsRaw)
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) throw new Error('Invalid CIDR')
  const ipInt = ipv4ToInt(ip)
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  const network = (ipInt & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  const hosts = bits >= 31 ? (bits === 32 ? 1 : 2) : Math.max(0, broadcast - network - 1)
  return {
    network: intToIpv4(network),
    broadcast: intToIpv4(broadcast),
    mask: intToIpv4(mask),
    firstHost: intToIpv4(bits >= 31 ? network : network + 1),
    lastHost: intToIpv4(bits >= 31 ? broadcast : broadcast - 1),
    hosts,
  }
}

export function chmodFromFlags(flags: boolean[]) {
  const oct = [0, 1, 2].map((i) => (flags[i * 3] ? 4 : 0) + (flags[i * 3 + 1] ? 2 : 0) + (flags[i * 3 + 2] ? 1 : 0)).join('')
  const sym = flags.map((on, i) => (on ? 'rwxrwxrwx'[i] : '-')).join('')
  return { octal: oct, symbolic: sym }
}

export function describeCron(expr: string) {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) throw new Error('Use 5 fields: minute hour day month weekday')
  const [min, hour, day, month, dow] = parts
  return `Runs at minute ${min}, hour ${hour}, day-of-month ${day}, month ${month}, weekday ${dow}.`
}

export function parseSemver(v: string) {
  const m = v.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/)
  if (!m) throw new Error('Invalid semver')
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] ?? '', build: m[5] ?? '' }
}

export function bumpSemver(v: string, level: 'major' | 'minor' | 'patch') {
  const s = parseSemver(v)
  if (level === 'major') return `${s.major + 1}.0.0`
  if (level === 'minor') return `${s.major}.${s.minor + 1}.0`
  return `${s.major}.${s.minor}.${s.patch + 1}`
}

export function convertBase(value: string, from: number, to: number) {
  const n = Number.parseInt(value, from)
  if (!Number.isFinite(n)) throw new Error('Invalid number')
  return n.toString(to)
}

export function stats(values: number[]) {
  if (!values.length) throw new Error('Need numbers')
  const sorted = [...values].sort((a, b) => a - b)
  const sum = values.reduce((a, b) => a + b, 0)
  const mean = sum / values.length
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length
  const freq = new Map<number, number>()
  values.forEach((v) => freq.set(v, (freq.get(v) ?? 0) + 1))
  const ranked = [...freq.entries()].sort((a, b) => b[1] - a[1])
  const topCount = ranked[0][1]
  const tied = ranked.filter(([, count]) => count === topCount).length > 1
  const mode = topCount < 2 || tied ? null : ranked[0][0]
  return { count: values.length, sum, mean, median, mode, min: sorted[0], max: sorted.at(-1)!, variance, stdev: Math.sqrt(variance) }
}

export function tipBreakdown(bill: number, tipPercent: number, people: number) {
  const tip = (bill * tipPercent) / 100
  const total = bill + tip
  const each = people ? total / people : total
  return {
    tip: Number(tip.toFixed(2)),
    total: Number(total.toFixed(2)),
    each: Number(each.toFixed(2)),
  }
}

export function markdownToPlain(markdown: string) {
  return markdown
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
}

export function generatePassword(length: number, opts: { upper: boolean; lower: boolean; digits: boolean; symbols: boolean }, random: (n: number) => Uint8Array) {
  const sets = [
    opts.upper ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '',
    opts.lower ? 'abcdefghijkmnopqrstuvwxyz' : '',
    opts.digits ? '23456789' : '',
    opts.symbols ? '!@#$%' : '',
  ].join('')
  if (!sets) throw new Error('Choose at least one character set')
  if (!Number.isInteger(length) || length < 4 || length > 128) throw new Error('Length must be a whole number from 4 to 128')
  return [...random(length)].map((b) => sets[b % sets.length]).join('')
}

export function uniquePassphrase(words: string[], count: number, randomIndex: (max: number) => number) {
  const pool = [...words]
  const picked: string[] = []
  while (picked.length < count && pool.length) {
    const i = randomIndex(pool.length)
    picked.push(pool.splice(i, 1)[0])
  }
  return picked.join('-')
}

export function loanPayment(principal: number, annualRate: number, years: number) {
  const r = annualRate / 100 / 12
  const n = years * 12
  const payment = r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n)
  return { payment, total: payment * n, interest: payment * n - principal }
}

export function bmi(weightKg: number, heightCm: number) {
  const m = heightCm / 100
  return weightKg / (m * m)
}

export function contrastReport(fg: string, bg: string) {
  const ratio = contrastRatio(fg, bg)
  return {
    ratio,
    aa: ratio >= 4.5,
    aaa: ratio >= 7,
    aaLarge: ratio >= 3,
  }
}

export function colorConvert(hex: string) {
  const { r, g, b } = hexToRgb(hex)
  const hsl = rgbToHsl(r, g, b)
  return { hex: rgbToHex(r, g, b), rgb: `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`, hsl: `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%)` }
}

export function paletteFrom(hex: string) {
  const { r, g, b } = hexToRgb(hex)
  const { h, s, l } = rgbToHsl(r, g, b)
  const mk = (dh: number) => {
    const c = hslToRgb(h + dh, s, l)
    return rgbToHex(c.r, c.g, c.b)
  }
  return { base: hex, complementary: mk(180), analogous: [mk(-30), hex, mk(30)], triadic: [hex, mk(120), mk(240)] }
}

export function timestampInfo(value: string) {
  const n = Number(value)
  const ms = value.length > 11 ? n : n * 1000
  const d = Number.isFinite(ms) ? new Date(ms) : new Date(value)
  if (Number.isNaN(d.getTime())) throw new Error('Invalid timestamp')
  return { iso: d.toISOString(), utc: d.toUTCString(), local: d.toString(), unix: Math.floor(d.getTime() / 1000) }
}

export function ageFrom(birth: string, now = new Date()) {
  const b = new Date(birth)
  let years = now.getFullYear() - b.getFullYear()
  let months = now.getMonth() - b.getMonth()
  let days = now.getDate() - b.getDate()
  if (days < 0) {
    months--
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate()
  }
  if (months < 0) {
    years--
    months += 12
  }
  return { years, months, days }
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

export function numberToWords(n: number): string {
  n = Math.trunc(n)
  if (n < 0) return `minus ${numberToWords(-n)}`
  if (n < 20) return ONES[n]
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberToWords(n % 100)}` : ''}`
  if (n < 1_000_000) return `${numberToWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberToWords(n % 1000)}` : ''}`
  return `${numberToWords(Math.floor(n / 1_000_000))} million${n % 1_000_000 ? ` ${numberToWords(n % 1_000_000)}` : ''}`
}

export function toRoman(n: number) {
  if (n < 1 || n > 3999) throw new Error('Use 1-3999')
  const map: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let out = ''
  for (const [v, s] of map) while (n >= v) { out += s; n -= v }
  return out
}

export function fromRoman(s: string) {
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
  let total = 0
  const up = s.toUpperCase()
  for (let i = 0; i < up.length; i++) {
    const cur = map[up[i]]
    const next = map[up[i + 1]]
    if (!cur) throw new Error('Invalid Roman numeral')
    total += next > cur ? -cur : cur
  }
  return total
}

export function jsonToSql(input: string, table = 'items') {
  const data = JSON.parse(input)
  const rows = (Array.isArray(data) ? data : [data]) as Record<string, unknown>[]
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const create = `CREATE TABLE ${table} (${cols.map((c) => `${c} TEXT`).join(', ')});`
  const inserts = rows.map((row) => `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlLit(row[c])).join(', ')});`)
  return [create, ...inserts].join('\n')
}

export function csvToSql(input: string, table = 'items') {
  return jsonToSql(JSON.stringify(csvToObjects(input)), table)
}

function sqlLit(v: unknown) {
  if (v == null) return 'NULL'
  return `'${String(v).replace(/'/g, "''")}'`
}

export function tsvCsv(input: string, to: 'csv' | 'tsv') {
  const rows = parseCsv(input, to === 'csv' ? '\t' : ',')
  return toCsv(rows, to === 'csv' ? ',' : '\t')
}

export function lorem(paragraphs: number) {
  const p = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
  return Array.from({ length: paragraphs }, () => p).join('\n\n')
}

export function fancyMap(text: string, upperStart: number, lowerStart: number, digitStart?: number) {
  return [...text].map((ch) => {
    const c = ch.charCodeAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(upperStart + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(lowerStart + c - 97)
    if (digitStart && c >= 48 && c <= 57) return String.fromCodePoint(digitStart + c - 48)
    return ch
  }).join('')
}

export function upsideDown(text: string) {
  const map: Record<string, string> = { a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z', '.': '˙', ',': "'", '?': '¿', '!': '¡', '"': '„', "'": ',', '(': ')', ')': '(' }
  return [...text.toLowerCase()].reverse().map((c) => map[c] ?? c).join('')
}

export function redactText(text: string) {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[phone]')
}

export function splitThread(text: string, limit = 280) {
  const words = text.trim().split(/\s+/)
  const posts: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length > limit - 6) {
      posts.push(current)
      current = word
    } else current = next
  }
  if (current) posts.push(current)
  return posts.map((p, i) => `${i + 1}/${posts.length} ${p}`).join('\n\n')
}

export function convertLength(value: number, from: string, to: string) {
  const m: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 }
  return (value * m[from]) / m[to]
}

export function convertWeight(value: number, from: string, to: string) {
  const kg: Record<string, number> = { mg: 1e-6, g: 0.001, kg: 1, t: 1000, oz: 0.0283495, lb: 0.453592 }
  return (value * kg[from]) / kg[to]
}

export function convertTemp(value: number, from: string, to: string) {
  const c = from === 'C' ? value : from === 'F' ? ((value - 32) * 5) / 9 : value - 273.15
  if (to === 'C') return c
  if (to === 'F') return (c * 9) / 5 + 32
  return c + 273.15
}

export function profitMargin(price: number, cost: number) {
  const profit = price - cost
  return { profit, margin: price ? (profit / price) * 100 : 0, markup: cost ? (profit / cost) * 100 : 0 }
}

export function breakEven(fixed: number, price: number, variable: number) {
  const contrib = price - variable
  if (contrib <= 0) throw new Error('Price must exceed variable cost')
  return fixed / contrib
}

export function parseGithubUrl(input: string) {
  const url = new URL(input)
  const parts = url.pathname.split('/').filter(Boolean)
  return { owner: parts[0] ?? '', repo: parts[1] ?? '', rest: parts.slice(2).join('/') }
}

export function jsonPath(input: string, path: string) {
  const data = JSON.parse(input)
  const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)
  let cur: unknown = data
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') throw new Error(`Missing ${part}`)
    cur = (cur as Record<string, unknown>)[part]
    if (cur === undefined) throw new Error(`Missing ${part}`)
  }
  return JSON.stringify(cur, null, 2) ?? 'undefined'
}

export function unicodeInspect(text: string) {
  return [...text]
    .map((ch) => {
      const cp = ch.codePointAt(0)!
      const bytes = [...new TextEncoder().encode(ch)].map((b) => b.toString(16).padStart(2, '0')).join(' ')
      return `${ch}  U+${cp.toString(16).toUpperCase().padStart(4, '0')}  ${bytes}`
    })
    .join('\n')
}

export function htmlToMarkdown(html: string) {
  return html
    .replace(/<h1[^>]*>(.*?)<\/h1>/gis, '# $1\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gis, '## $1\n')
    .replace(/<strong[^>]*>(.*?)<\/strong>/gis, '**$1**')
    .replace(/<b[^>]*>(.*?)<\/b>/gis, '**$1**')
    .replace(/<em[^>]*>(.*?)<\/em>/gis, '*$1*')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gis, '[$2]($1)')
    .replace(/<li[^>]*>(.*?)<\/li>/gis, '- $1\n')
    .replace(/<br\s*\/?>/gis, '\n')
    .replace(/<\/p>/gis, '\n\n')
    .replace(/<[^>]+>/g, '')
    .trim()
}

export function optimizeSvg(svg: string) {
  return svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim()
}

export const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.json': 'application/json', '.csv': 'text/csv',
  '.zip': 'application/zip', '.txt': 'text/plain', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.dxf': 'image/vnd.dxf',
}
