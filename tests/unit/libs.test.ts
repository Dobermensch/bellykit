import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { encodeWav, makeNoiseBuffer, makeToneBuffer } from '../../src/lib/audio'
import { contrastRatio, hexToRgb, hslToRgb, relativeLuminance, rgbToHex, rgbToHsl } from '../../src/lib/color'
import { decryptBytes, encryptBytes, fromBase64, fromBase64Url, pemWrap, randomBytes, toBase64, toBase64Url } from '../../src/lib/crypto'
import { csvToObjects, objectsToCsv, parseCsv, toCsv } from '../../src/lib/csv'
import { detectFile, KIND_TOOLS } from '../../src/lib/detect'
import { copyText, downloadBlob, downloadText, formatBytes, readFileAsArrayBuffer, readFileAsDataURL, readFileAsText } from '../../src/lib/download'
import { encodeGif } from '../../src/lib/gif'
import { md5, sha } from '../../src/lib/hash'
import { canvasToBlob, drawToCanvas, extForFormat, loadImage, mimeForFormat, processPixels } from '../../src/lib/image'
import {
  ageFrom,
  bmi,
  breakEven,
  buildUtm,
  bumpSemver,
  chmodFromFlags,
  cleanUrl,
  colorConvert,
  contrastReport,
  convertBase,
  convertLength,
  convertTemp,
  convertWeight,
  csvToSql,
  decodeHtml,
  decodeJwt,
  describeCron,
  encodeHtml,
  extractEmails,
  extractHashtags,
  extractUrls,
  fancyMap,
  flattenJson,
  formatCss,
  formatHtml,
  formatJson,
  formatSql,
  formatXml,
  fromBase32,
  fromBase64Utf8,
  fromMorse,
  fromRoman,
  hexToText,
  htmlToMarkdown,
  ipv4ToInt,
  jsonDiff,
  jsonPath,
  jsonToSql,
  jsonToTypescript,
  kebabCase,
  lineDiff,
  lorem,
  minifyJson,
  numberToWords,
  optimizeSvg,
  paletteFrom,
  parseGithubUrl,
  parseSemver,
  parseUrl,
  profitMargin,
  redactText,
  rot13,
  snakeCase,
  sortKeys,
  sortLines,
  stats,
  splitThread,
  stripHtml,
  textToHex,
  timestampInfo,
  toBase32,
  toBase64Utf8,
  toMorse,
  toRoman,
  toSentenceCase,
  toTitleCase,
  tsvCsv,
  unicodeInspect,
  upsideDown,
  validateJson,
} from '../../src/lib/logic'
import {
  compressPdf,
  extractPages,
  imagesToPdf,
  loadPdf,
  markdownToPdf,
  mergePdfs,
  numberPdfPages,
  resolvePdfWorker,
  rotatePdf,
  stampPdf,
  stripPdfMetadata,
  textToPdf,
} from '../../src/lib/pdf'
import {
  clearStagedFile,
  consumeHandoff,
  markHandoff,
  pushRecent,
  readFavorites,
  readRecent,
  readStagedFile,
  stageFile,
  toggleFavorite,
  writeFavorites,
} from '../../src/lib/storage'
import { hmacJwt, totp } from '../../src/lib/totp'

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function samplePdf(pages = 2) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage([200, 200])
  doc.setTitle('Title')
  doc.setAuthor('Author')
  return new Blob([await doc.save()], { type: 'application/pdf' })
}

describe('csv branches', () => {
  it('handles BOM, escaped quotes, CRLF, and empty input', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x""y",2\n')).toEqual([['a', 'b'], ['x"y', '2']])
    expect(parseCsv('')).toEqual([])
    expect(toCsv([['a,b', 'c"d']])).toContain('"a,b"')
    expect(csvToObjects('')).toEqual([])
    expect(csvToObjects(',n\nAda,1')[0].column_1).toBe('Ada')
    expect(objectsToCsv([])).toBe('')
    expect(objectsToCsv([{ a: null, b: { n: 1 } }])).toContain('"{""n"":1}"')
  })
})

describe('color branches', () => {
  it('converts short hex, gray, and each hue sector', () => {
    expect(hexToRgb('#f00')).toEqual({ r: 255, g: 0, b: 0 })
    expect(rgbToHsl(10, 10, 10).s).toBe(0)
    expect(rgbToHsl(0, 255, 0).h).toBeGreaterThan(100)
    expect(rgbToHsl(0, 0, 255).h).toBeGreaterThan(200)
    expect(hslToRgb(-30, 50, 50).r).toBeGreaterThan(0)
    expect(hslToRgb(90, 50, 40).g).toBeGreaterThan(0)
    expect(hslToRgb(150, 50, 40).g).toBeGreaterThan(0)
    expect(hslToRgb(210, 50, 40).b).toBeGreaterThan(0)
    expect(hslToRgb(270, 50, 40).b).toBeGreaterThan(0)
    expect(hslToRgb(330, 50, 40).r).toBeGreaterThan(0)
    expect(rgbToHex(-4, 300, 12.2)).toBe('#00ff0c')
    expect(relativeLuminance('#000000')).toBe(0)
    expect(contrastRatio('#ffffff', '#000000')).toBeGreaterThan(20)
  })
})

describe('crypto helpers', () => {
  it('round-trips base64 and encrypted bytes', async () => {
    const bytes = randomBytes(8)
    expect(fromBase64(toBase64(bytes))).toEqual(bytes)
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes)
    const cipher = await encryptBytes(new TextEncoder().encode('file'), 'pw')
    expect(new TextDecoder().decode(await decryptBytes(cipher, 'pw'))).toBe('file')
    await expect(decryptBytes(new Uint8Array([1, 2, 3]), 'pw')).rejects.toThrow(/Bellykit/)
    expect(pemWrap('PUBLIC KEY', bytes.buffer)).toContain('BEGIN PUBLIC KEY')
  })
})

describe('detection', () => {
  it('classifies magic bytes and text payloads', async () => {
    await expect(detectFile(new File([PNG], 'a.png', { type: '' }))).resolves.toMatchObject({ kind: 'image', label: 'PNG image' })
    await expect(detectFile(new File([Uint8Array.from([0xff, 0xd8, 0xff, 0x00])], 'a.jpg'))).resolves.toMatchObject({ label: 'JPEG image' })
    await expect(detectFile(new File(['GIF89a'], 'a.gif'))).resolves.toMatchObject({ label: 'GIF image' })
    const webp = new Uint8Array(12)
    webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45])
    await expect(detectFile(new File([webp], 'a.webp'))).resolves.toMatchObject({ label: 'WebP image' })
    await expect(detectFile(new File(['x'], 'a.bmp', { type: 'image/bmp' }))).resolves.toMatchObject({ kind: 'image' })
    await expect(detectFile(new File(['%PDF-1.4'], 'a.pdf'))).resolves.toMatchObject({ kind: 'pdf' })
    await expect(detectFile(new File([Uint8Array.from([0x50, 0x4b, 0x03, 0x04])], 'a.zip'))).resolves.toMatchObject({ kind: 'zip' })
    await expect(detectFile(new File(['<svg></svg>'], 'a.svg', { type: 'image/svg+xml' }))).resolves.toMatchObject({ kind: 'svg' })
    await expect(detectFile(new File(['{}'], 'a.json', { type: 'application/json' }))).resolves.toMatchObject({ kind: 'json' })
    await expect(detectFile(new File(['a,b'], 'a.csv', { type: 'text/csv' }))).resolves.toMatchObject({ kind: 'csv' })
    await expect(detectFile(new File(['x'], 'a.wav', { type: 'audio/wav' }))).resolves.toMatchObject({ kind: 'audio' })
    await expect(detectFile(new File(['x'], 'a.mp4', { type: 'video/mp4' }))).resolves.toMatchObject({ kind: 'video' })
    await expect(detectFile(new File(['x'], 'a.woff2'))).resolves.toMatchObject({ kind: 'font' })
    await expect(detectFile(new File(['{"a":1}'], 'a.txt', { type: 'text/plain' }))).resolves.toMatchObject({ kind: 'json' })
    await expect(detectFile(new File(['a,b\n1,2'], 'a.md', { type: 'text/markdown' }))).resolves.toMatchObject({ kind: 'csv' })
    await expect(detectFile(new File(['hello'], 'a.txt', { type: 'text/plain' }))).resolves.toMatchObject({ kind: 'text' })
    await expect(detectFile(new File(['x'], 'a.bin'))).resolves.toMatchObject({ kind: 'unknown' })
    expect(KIND_TOOLS.pdf).toContain('pdf-merge')
  })
})

describe('download and image helpers', () => {
  it('formats sizes and reads files', async () => {
    expect(formatBytes(12)).toBe('12 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB')
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' })
    expect(await readFileAsText(file)).toBe('hello')
    expect((await readFileAsArrayBuffer(file)).byteLength).toBe(5)
    expect(await readFileAsDataURL(file)).toMatch(/^data:/)
    downloadText('hi', 'hi.txt')
    downloadBlob(new Blob(['x']), 'x.bin')
    await copyText('copied')
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('copied')
  })

  it('loads an image and processes pixels', async () => {
    const img = await loadImage(new Blob([PNG], { type: 'image/png' }))
    const canvas = drawToCanvas(img, 0, 0)
    expect(canvas.width).toBe(1)
    const processed = processPixels(img, (data) => {
      data[0] = 1
    })
    expect((await canvasToBlob(processed)).type).toBe('image/png')
    expect(mimeForFormat('jpg')).toBe('image/jpeg')
    expect(mimeForFormat('webp')).toBe('image/webp')
    expect(extForFormat('jpeg')).toBe('jpg')
    expect(extForFormat('webp')).toBe('webp')
    expect(extForFormat('png')).toBe('png')
  })
})

describe('audio gif hash totp', () => {
  it('encodes wav, tone, noise, and gif', async () => {
    const tone = await makeToneBuffer(440, 0.05, 'square')
    const noise = await makeNoiseBuffer(0.05)
    expect((await encodeWav(tone).arrayBuffer()).byteLength).toBeGreaterThan(44)
    expect(noise.length).toBeGreaterThan(0)
    const frame = { data: new Uint8ClampedArray(16 * 4).fill(120), width: 4, height: 4, colorSpace: 'srgb' } as ImageData
    const gif = encodeGif([frame, frame], 10)
    expect(await gif.text()).toContain('GIF89a')
    expect(md5(new TextEncoder().encode(''))).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(await sha('SHA-256', new TextEncoder().encode('abc'))).toHaveLength(64)
    expect(await totp('JBSWY3DPEHPK3PXP', 0)).toMatch(/^\d{6}$/)
    await expect(totp('!!!!')).rejects.toThrow(/Base32/)
    expect(await hmacJwt({ alg: 'HS256' }, { sub: 'ada' }, 'secret')).toMatch(/\./)
  })
})

describe('storage', () => {
  it('persists favorites, recents, handoff, and staged files', async () => {
    expect(readFavorites()).toEqual([])
    writeFavorites(['jwt-decoder'])
    expect(toggleFavorite('jwt-decoder')).toEqual([])
    expect(toggleFavorite('pdf-merge')).toEqual(['pdf-merge'])
    expect(pushRecent('a')).toEqual(['a'])
    expect(pushRecent('a')[0]).toBe('a')
    localStorage.setItem('bellykit:favorites', '{')
    localStorage.setItem('bellykit:recent', '{')
    expect(readFavorites()).toEqual([])
    expect(readRecent()).toEqual([])
    markHandoff()
    expect(consumeHandoff()).toBe(true)
    expect(consumeHandoff()).toBe(false)
    await stageFile({ name: 'a.txt', type: 'text/plain', size: 1, blob: new Blob(['a']), detected: 'text' })
    expect((await readStagedFile())?.name).toBe('a.txt')
    await clearStagedFile()
    expect(await readStagedFile()).toBeNull()
  })
})

describe('logic coverage', () => {
  it('covers formatters, encodings, and converters', () => {
    expect(minifyJson('{"a":1}')).toBe('{"a":1}')
    expect(validateJson('{')).toMatch(/JSON|Unexpected|Expected/)
    expect(validateJson('{"a":1}')).toBe('Valid JSON')
    expect(flattenJson({ a: { b: 1 }, c: [2] })).toEqual({ 'a.b': 1, 'c[0]': 2 })
    expect(sortKeys({ b: 1, a: { d: 1, c: 2 } })).toEqual({ a: { c: 2, d: 1 }, b: 1 })
    expect(jsonDiff('{"a":1}', '{"a":2,"b":3}')).toContain('~ a')
    expect(jsonDiff('{"a":1}', '{"a":1}')).toBe('No differences')
    expect(jsonToTypescript('[{"name":"Ada","n":1}]')).toContain('interface')
    expect(jsonToTypescript('[]')).toBe('export type Root = unknown[]')
    expect(toTitleCase('hello belly')).toBe('Hello Belly')
    expect(toSentenceCase('hello. world')).toBe('Hello. World')
    expect(snakeCase('Hello Belly')).toBe('hello_belly')
    expect(kebabCase('Hello Belly')).toBe('hello-belly')
    expect(sortLines('b\na')).toBe('a\nb')
    expect(sortLines('aa\nb', 'length')).toBe('b\naa')
    expect(extractUrls('see https://bellykit.test/a')).toContain('https://bellykit.test/a')
    expect(extractEmails('a@b.co a@b.co')).toBe('a@b.co')
    expect(extractHashtags('#One #one')).toContain('#One')
    expect(stripHtml('<b>Hi</b>')).toBe('Hi')
    expect(rot13('Az')).toBe('Nm')
    expect(fromMorse(toMorse('SOS'))).toBe('SOS')
    expect(fromBase64Utf8(toBase64Utf8('hé'))).toBe('hé')
    expect(decodeHtml(encodeHtml('<a>"&'))).toBe('<a>"&')
    expect(hexToText(textToHex('Hi'))).toBe('Hi')
    expect(fromBase32(toBase32('Hi'))).toBe('Hi')
    expect(() => fromBase32('!!!!')).toThrow(/Base32/)
    expect(decodeJwt('Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEiLCJpYXQiOjF9.sig').payload.sub).toBe('ada')
    expect(() => decodeJwt('nope')).toThrow(/3-part/)
    expect(lineDiff('a\nb', 'a\nc')).toContain('- b')
    expect(formatXml('<a><b>x</b></a>')).toContain('<b>')
    expect(formatCss('a{color:red;}')).toContain('color')
    expect(formatHtml('<p>Hi</p>')).toContain('<p>')
    expect(parseUrl('https://ex.com/a?x=1#h').params.x).toBe('1')
    expect(cleanUrl('https://ex.com/?utm_source=x&keep=1')).toContain('keep=1')
    expect(buildUtm('https://ex.com', 'src', 'med', 'camp')).toContain('utm_campaign=camp')
    expect(ipv4ToInt('1.2.3.4')).toBeGreaterThan(0)
    expect(() => ipv4ToInt('1.2.3')).toThrow(/IPv4/)
    expect(chmodFromFlags(Array(9).fill(true)).octal).toBe('777')
    expect(describeCron('0 1 2 3 4')).toContain('minute 0')
    expect(() => describeCron('1 2')).toThrow(/5 fields/)
    expect(parseSemver('v1.2.3-beta+1').prerelease).toBe('beta')
    expect(() => parseSemver('nope')).toThrow(/semver/)
    expect(bumpSemver('1.2.3', 'major')).toBe('2.0.0')
    expect(bumpSemver('1.2.3', 'minor')).toBe('1.3.0')
    expect(bumpSemver('1.2.3', 'patch')).toBe('1.2.4')
    expect(convertBase('ff', 16, 10)).toBe('255')
    expect(() => convertBase('zz', 10, 16)).toThrow(/Invalid/)
    expect(() => stats([])).toThrow(/Need numbers/)
    expect(bmi(70, 175)).toBeGreaterThan(20)
    expect(contrastReport('#000', '#fff').aaa).toBe(true)
    expect(colorConvert('#112233').rgb).toContain('rgb')
    expect(paletteFrom('#336699').triadic).toHaveLength(3)
    expect(timestampInfo('0').unix).toBe(0)
    expect(() => timestampInfo('nope')).toThrow(/timestamp/)
    expect(ageFrom('2000-01-15', new Date('2020-03-10')).years).toBe(20)
    expect(numberToWords(-12)).toContain('minus')
    expect(numberToWords(1001)).toContain('thousand')
    expect(numberToWords(1_000_001)).toContain('million')
    expect(toRoman(1994)).toBe('MCMXCIV')
    expect(() => toRoman(0)).toThrow(/1-3999/)
    expect(fromRoman('XIV')).toBe(14)
    expect(() => fromRoman('Z')).toThrow(/Roman/)
    expect(jsonToSql('[{"a":"O\'Reilly"}]')).toContain("O''Reilly")
    expect(jsonToSql('[]')).toBe('')
    expect(csvToSql('a\n1')).toContain('INSERT')
    expect(tsvCsv('a\tb', 'csv')).toBe('a,b')
    expect(tsvCsv('a,b', 'tsv')).toBe('a\tb')
    expect(lorem(2).split('\n\n')).toHaveLength(2)
    expect(fancyMap('A1', 0x1d400, 0x1d41a, 0x1d7ce)).not.toBe('A1')
    expect(upsideDown('Hello!')).toContain('¡')
    expect(redactText('mail a@b.co 555-123-4567')).toContain('[email]')
    expect(splitThread('one two three four', 12)).toContain('1/')
    expect(convertLength(1, 'm', 'cm')).toBe(100)
    expect(convertWeight(1, 'kg', 'g')).toBe(1000)
    expect(convertTemp(32, 'F', 'C')).toBeCloseTo(0)
    expect(convertTemp(0, 'C', 'K')).toBeCloseTo(273.15)
    expect(profitMargin(0, 0).margin).toBe(0)
    expect(breakEven(100, 20, 10)).toBe(10)
    expect(() => breakEven(100, 5, 10)).toThrow(/Price/)
    expect(parseGithubUrl('https://github.com/org/repo/issues').repo).toBe('repo')
    expect(jsonPath('{"user":{"name":"Ada"}}', 'user.name')).toContain('Ada')
    expect(() => jsonPath('{"a":1}', 'a.b')).toThrow(/Missing/)
    expect(unicodeInspect('A')).toContain('U+0041')
    expect(htmlToMarkdown('<h1>Hi</h1><p><strong>x</strong></p>')).toContain('# Hi')
    expect(optimizeSvg('<!--c--><svg>  <g></g> </svg>')).toBe('<svg><g></g></svg>')
    expect(formatJson('{"a":1}')).toContain('\n')
    expect(formatSql('select 1')).toContain('SELECT')
  })
})

describe('pdf helpers', () => {
  it('merges, extracts, rotates, stamps, and strips metadata', async () => {
    const a = await samplePdf(1)
    const b = await samplePdf(1)
    const merged = await mergePdfs([a, b])
    expect((await loadPdf(merged)).getPageCount()).toBe(2)
    const extracted = await extractPages(merged, [1])
    expect((await loadPdf(extracted)).getPageCount()).toBe(1)
    expect((await loadPdf(await rotatePdf(a, 90))).getPageCount()).toBe(1)
    expect((await loadPdf(await stampPdf(a, 'CONFIDENTIAL', { size: 12, opacity: 0.4, rotate: 10, y: 40 }))).getPageCount()).toBe(1)
    expect((await loadPdf(await numberPdfPages(merged))).getPageCount()).toBe(2)
    const stripped = await loadPdf(await stripPdfMetadata(await samplePdf(1)))
    expect(stripped.getTitle() || '').toBe('')
    expect((await loadPdf(await compressPdf(a))).getPageCount()).toBe(1)
    const png = new Blob([PNG], { type: 'image/png' })
    expect((await loadPdf(await imagesToPdf([png]))).getPageCount()).toBe(1)
    const md = await markdownToPdf('# Title\n\n**bold** and `code`\n' + 'line\n'.repeat(80))
    expect((await loadPdf(md)).getPageCount()).toBeGreaterThan(1)
    const text = await textToPdf(`${'word '.repeat(80)}\n`.repeat(80), 'Doc')
    expect((await loadPdf(text)).getPageCount()).toBeGreaterThan(1)
    expect(resolvePdfWorker('file:///worker.mjs')).toBe('file:///worker.mjs')
    expect(resolvePdfWorker('/assets/worker.mjs')).toMatch(/^file:/)
  })
})
