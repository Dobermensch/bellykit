import { describe, expect, it } from 'vitest'
import { parseCsv, csvToObjects, objectsToCsv } from '../../src/lib/csv'
import { contrastRatio, hexToRgb, rgbToHex } from '../../src/lib/color'
import { md5 } from '../../src/lib/hash'
import {
  camelCase,
  csvToJson,
  decodeJwt,
  formatJson,
  formatSql,
  generatePassword,
  jsonToCsv,
  loanPayment,
  markdownToPlain,
  slugify,
  stats,
  subnetInfo,
  tipBreakdown,
  uniqueLines,
  uniquePassphrase,
  wordStats,
} from '../../src/lib/logic'
import { KIND_TOOLS, detectFile } from '../../src/lib/detect'
import { searchTools, TOOL_MAP, TOOLS, toolsInCategory, CATEGORIES } from '../../src/catalog'

describe('catalog', () => {
  it('covers all 12 categories with working tools', () => {
    expect(CATEGORIES).toHaveLength(12)
    for (const cat of CATEGORIES) {
      expect(toolsInCategory(cat.id).length).toBeGreaterThan(5)
    }
    expect(TOOLS.length).toBeGreaterThan(540)
  })

  it('search finds JWT and image tools', () => {
    expect(searchTools('jwt').some((t) => t.slug === 'jwt-decoder')).toBe(true)
    expect(searchTools('compress').some((t) => t.slug === 'image-compress')).toBe(true)
  })
})

describe('json and csv', () => {
  it('formats and converts json/csv', () => {
    expect(formatJson('{"b":1,"a":2}')).toContain('\n')
    const csv = jsonToCsv('[{"name":"Ada","n":1}]')
    expect(csv).toContain('name')
    expect(JSON.parse(csvToJson('name,n\nAda,1'))[0].name).toBe('Ada')
  })

  it('parses quoted csv', () => {
    const rows = parseCsv('a,b\n"x,y",2')
    expect(rows[1][0]).toBe('x,y')
    expect(csvToObjects('name\nLin')[0].name).toBe('Lin')
    expect(objectsToCsv([{ a: 1 }])).toContain('a')
  })
})

describe('text helpers', () => {
  it('counts words and slugifies', () => {
    expect(wordStats('one two three').words).toBe(3)
    expect(slugify('Hello, Bellykit!')).toBe('hello-bellykit')
    expect(camelCase('hello belly kit')).toBe('helloBellyKit')
    expect(uniqueLines('a\nb\na')).toBe('a\nb')
  })
})

describe('developer helpers', () => {
  it('decodes a jwt payload', () => {
    const token = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEiLCJleHAiOjQxMDI0NDQ4MDB9.sig'
    const decoded = decodeJwt(token)
    expect(decoded.payload.sub).toBe('ada')
  })

  it('computes subnet and md5', () => {
    const info = subnetInfo('192.168.1.10/24')
    expect(info.network).toBe('192.168.1.0')
    expect(info.hosts).toBe(254)
    expect(md5(new TextEncoder().encode('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72')
  })
})

describe('math and color', () => {
  it('formats SQL on word boundaries and reports no mode for unique values', () => {
    const formatted = formatSql("SELECT id FROM orders WHERE status = 'paid' ORDER BY id")
    expect(formatted).toContain('FROM orders')
    expect(formatted).toContain('ORDER BY id')
    expect(formatted).not.toMatch(/FROM\s*\/\s*or/)
    expect(formatted).not.toContain('OR DER')
    expect(stats([1, 2, 3, 4, 5]).mode).toBeNull()
    expect(stats([1, 2, 2, 3]).mode).toBe(2)
    expect(tipBreakdown(80, 18, 2)).toEqual({ tip: 14.4, total: 94.4, each: 47.2 })
    expect(markdownToPlain('# Bellykit')).toBe('Bellykit')
    const password = generatePassword(12, { upper: false, lower: true, digits: true, symbols: false }, (n) => Uint8Array.from({ length: n }, (_, i) => i + 3))
    expect(password).toHaveLength(12)
    expect(password).toMatch(/^[a-z0-9]+$/)
    expect(() => generatePassword(0, { upper: true, lower: true, digits: true, symbols: true }, (n) => new Uint8Array(n))).toThrow(/Length/)
    expect(() => generatePassword(12, { upper: false, lower: false, digits: false, symbols: false }, (n) => new Uint8Array(n))).toThrow(/character set/)
    const phrase = uniquePassphrase(['amber', 'cedar', 'harbor', 'lotus', 'pebble'], 5, (max) => 0 % max)
    expect(new Set(phrase.split('-')).size).toBe(5)
  })

  it('detects DXF by extension before generic image MIME types', async () => {
    const file = new File(['0\nSECTION\n'], 'plan.dxf', { type: 'image/vnd.dxf' })
    await expect(detectFile(file)).resolves.toMatchObject({ kind: 'dxf' })
    expect(KIND_TOOLS.image).toContain('images-to-pdf')
    expect(KIND_TOOLS.image.every((slug) => TOOL_MAP.has(slug))).toBe(true)
    expect(KIND_TOOLS.dxf).toContain('dxf-viewer')
  })

  it('computes stats, loans, and contrast', () => {
    const s = stats([1, 2, 3, 4])
    expect(s.mean).toBe(2.5)
    expect(loanPayment(1000, 0, 1).payment).toBeCloseTo(1000 / 12)
    expect(hexToRgb('#ff0000')).toEqual({ r: 255, g: 0, b: 0 })
    expect(rgbToHex(255, 0, 0)).toBe('#ff0000')
    expect(contrastRatio('#000000', '#ffffff')).toBeGreaterThan(20)
  })
})
