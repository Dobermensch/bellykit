import { describe, expect, it } from 'vitest'
import { parseCsv, csvToObjects, objectsToCsv } from '../../src/lib/csv'
import { contrastRatio, hexToRgb, rgbToHex } from '../../src/lib/color'
import { md5 } from '../../src/lib/hash'
import {
  camelCase,
  csvToJson,
  decodeJwt,
  formatJson,
  jsonToCsv,
  loanPayment,
  slugify,
  stats,
  subnetInfo,
  uniqueLines,
  wordStats,
} from '../../src/lib/logic'
import { searchTools, TOOLS, toolsInCategory, CATEGORIES } from '../../src/catalog'

describe('catalog', () => {
  it('covers all 12 categories with working tools', () => {
    expect(CATEGORIES).toHaveLength(12)
    for (const cat of CATEGORIES) {
      expect(toolsInCategory(cat.id).length).toBeGreaterThan(5)
    }
    expect(TOOLS.length).toBeGreaterThan(200)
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
  it('computes stats, loans, and contrast', () => {
    const s = stats([1, 2, 3, 4])
    expect(s.mean).toBe(2.5)
    expect(loanPayment(1000, 0, 1).payment).toBeCloseTo(1000 / 12)
    expect(hexToRgb('#ff0000')).toEqual({ r: 255, g: 0, b: 0 })
    expect(rgbToHex(255, 0, 0)).toBe('#ff0000')
    expect(contrastRatio('#000000', '#ffffff')).toBeGreaterThan(20)
  })
})
