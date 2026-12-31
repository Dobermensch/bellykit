import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSZip from 'jszip'

const fixtures = join(process.cwd(), 'tests/fixtures')

test.beforeAll(async () => {
  mkdirSync(fixtures, { recursive: true })
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  writeFileSync(join(fixtures, 'pixel.png'), png)
  const pdf = await PDFDocument.create()
  pdf.addPage([200, 200])
  writeFileSync(join(fixtures, 'one.pdf'), await pdf.save())
  writeFileSync(join(fixtures, 'data.json'), '{"hello":"bellykit"}')
  writeFileSync(join(fixtures, 'plan.dxf'), '0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n0\n20\n0\n11\n10\n21\n10\n0\nENDSEC\n0\nEOF\n')
  const titled = await PDFDocument.create()
  titled.addPage([240, 240])
  titled.setTitle('Big title')
  titled.setAuthor('Someone')
  writeFileSync(join(fixtures, 'titled.pdf'), await titled.save())
})

test('homepage, categories, and search work', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /never leave your browser/i })).toBeVisible()
  await expect(page.getByText('Drop a file here')).toBeVisible()
  await page.goto('/images')
  await expect(page.getByRole('heading', { name: 'Images', exact: true })).toBeVisible()
  await page.goto('/pdf')
  await expect(page.getByRole('heading', { name: 'PDF', exact: true })).toBeVisible()
  await page.keyboard.press('Control+K')
  await page.getByPlaceholder('Search Bellykit tools').fill('jwt decoder')
  await page.getByRole('link', { name: /JWT Decoder/ }).click()
  await expect(page.getByRole('heading', { name: 'JWT Decoder' })).toBeVisible()
})

test('drop zone detects a json file and paste works', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'data.json'))
  await expect(page.getByText('JSON data')).toBeVisible()
  await expect(page.locator('.drop').getByRole('link', { name: 'JSON Formatter' })).toBeVisible()

  await page.evaluate(async () => {
    const blob = new Blob(['{"pasted":true}'], { type: 'application/json' })
    const file = new File([blob], 'paste.json', { type: 'application/json' })
    const data = new DataTransfer()
    data.items.add(file)
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }))
  })
  await expect(page.getByText('paste.json')).toBeVisible()
})

test('favorites and recently used persist after reload', async ({ page }) => {
  await page.goto('/tools/word-counter')
  await page.getByRole('button', { name: 'Add favorite' }).click()
  await page.goto('/')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Favorites' })).toBeVisible()
  await expect(page.locator('.section').filter({ hasText: 'Favorites' }).getByText('Word Counter')).toBeVisible()
  await expect(page.locator('.section').filter({ hasText: 'Recently used' }).getByText('Word Counter')).toBeVisible()
})

const samples: { slug: string; action: (page: import('@playwright/test').Page) => Promise<void> }[] = [
  {
    slug: 'json-formatter',
    action: async (page) => {
      await page.locator('textarea').fill('{"a":1}')
      await expect(page.locator('.out')).toContainText('"a": 1')
    },
  },
  {
    slug: 'word-counter',
    action: async (page) => {
      await page.locator('textarea').fill('one two three')
      await expect(page.locator('.out')).toContainText('Words: 3')
    },
  },
  {
    slug: 'jwt-decoder',
    action: async (page) => {
      await page.locator('textarea').fill('eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEifQ.sig')
      await expect(page.locator('.out')).toContainText('ada')
    },
  },
  {
    slug: 'regex-tester',
    action: async (page) => {
      await expect(page.locator('.out')).toContainText('Bellykit')
    },
  },
  {
    slug: 'password-generator',
    action: async (page) => {
      await page.locator('input[type=number]').fill('12')
      await page.getByLabel('Symbols').uncheck()
      await page.getByRole('button', { name: 'Generate' }).click()
      const value = (await page.locator('.out').innerText()).trim()
      expect(value).toHaveLength(12)
      expect(value).toMatch(/^[A-Za-z0-9]+$/)
      await page.locator('input[type=number]').fill('0')
      await page.getByRole('button', { name: 'Generate' }).click()
      await expect(page.getByText('Length must be a whole number')).toBeVisible()
      await expect(page.locator('.out')).not.toContainText(value)
    },
  },
  {
    slug: 'qr-generator',
    action: async (page) => {
      await page.getByRole('button', { name: 'Generate' }).click()
      await expect(page.getByAltText('QR code')).toBeVisible()
    },
  },
  {
    slug: 'color-tools',
    action: async (page) => {
      await expect(page.locator('.out')).toContainText('rgb')
    },
  },
  {
    slug: 'loan-calculator',
    action: async (page) => {
      await expect(page.locator('.out')).toContainText('payment')
    },
  },
  {
    slug: 'profit-margin',
    action: async (page) => {
      await expect(page.locator('.out')).toContainText('margin')
    },
  },
  {
    slug: 'thread-splitter',
    action: async (page) => {
      await page.locator('textarea').fill('This is a long social post that should split into numbered thread parts for sharing.')
      await expect(page.locator('.out')).toContainText('1/')
    },
  },
  {
    slug: 'tone-generator',
    action: async (page) => {
      const downloadPromise = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export WAV' }).click()
      const download = await downloadPromise
      const path = await download.path()
      const bytes = readFileSync(path!)
      expect(bytes.subarray(0, 4).toString()).toBe('RIFF')
      expect(bytes.subarray(8, 12).toString()).toBe('WAVE')
    },
  },
  {
    slug: 'sql-formatter',
    action: async (page) => {
      await page.locator('textarea').fill("SELECT id FROM orders WHERE status = 'paid' ORDER BY id")
      const out = page.locator('.out')
      await expect(out).toContainText('FROM orders')
      await expect(out).toContainText('ORDER BY id')
      await expect(out).not.toContainText('OR DER')
    },
  },
  {
    slug: 'tip-calculator',
    action: async (page) => {
      await expect(page.locator('.out')).toContainText('total 94.40')
      await expect(page.locator('.out')).not.toContainText('94.399999')
    },
  },
  {
    slug: 'statistics-calculator',
    action: async (page) => {
      await page.locator('textarea').fill('1 2 3 4 5')
      await expect(page.locator('.out')).toContainText('"mode": null')
    },
  },
  {
    slug: 'uuid-generator',
    action: async (page) => {
      await page.getByRole('button', { name: 'Generate' }).click()
      await expect(page.locator('.out')).toContainText('-')
    },
  },
]

for (const sample of samples) {
  test(`tool ${sample.slug} works`, async ({ page }) => {
    await page.goto(`/tools/${sample.slug}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await sample.action(page)
  })
}

test('image compress and pdf merge flows', async ({ page }) => {
  await page.goto('/tools/image-compress')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'pixel.png'))
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Compress' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/compressed/)
  const compressedPath = await download.path()
  const compressed = readFileSync(compressedPath!)
  expect(compressed.subarray(0, 3).toString('hex')).toBe('ffd8ff')

  await page.goto('/tools/pdf-merge')
  await page.locator('input[type=file]').setInputFiles([join(fixtures, 'one.pdf'), join(fixtures, 'one.pdf')])
  const pdfDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge' }).click()
  const merged = await pdfDownload
  expect(merged.suggestedFilename()).toBe('merged.pdf')
  const mergedDoc = await PDFDocument.load(readFileSync((await merged.path())!))
  expect(mergedDoc.getPageCount()).toBe(2)
})

test('zip create and file hash', async ({ page }) => {
  await page.goto('/tools/zip-create')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'data.json'))
  const zipDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Create ZIP' }).click()
  const zipFile = await zipDownload
  expect(zipFile.suggestedFilename()).toBe('archive.zip')
  const zip = await JSZip.loadAsync(readFileSync((await zipFile.path())!))
  expect(Object.keys(zip.files)).toContain('data.json')
  expect(await zip.file('data.json')!.async('string')).toContain('bellykit')

  await page.goto('/tools/file-hash')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'data.json'))
  await page.getByRole('button', { name: 'Hash' }).click()
  await expect(page.locator('.out')).toContainText('SHA-256')
})

test('drop zone suggests DXF and image PDF tools, and PDF Merge loads the staged file', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({
    name: 'plan.dxf',
    mimeType: 'image/vnd.dxf',
    buffer: readFileSync(join(fixtures, 'plan.dxf')),
  })
  await expect(page.getByText('DXF drawing')).toBeVisible()
  await expect(page.locator('.drop').getByRole('link', { name: 'DXF Viewer' })).toBeVisible()

  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'pixel.png'))
  await expect(page.locator('.drop').getByRole('link', { name: 'Images to PDF' })).toBeVisible()
  await page.locator('.drop').getByRole('link', { name: 'Images to PDF' }).click()
  await expect(page.getByText('1 files selected')).toBeVisible()

  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'one.pdf'))
  await page.locator('.drop').getByRole('link', { name: 'PDF Merge' }).click()
  await expect(page.getByText('1 files selected')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'titled.pdf'))
  await expect(page.getByText('2 files selected')).toBeVisible()
  const mergeDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge' }).click()
  const merged = await PDFDocument.load(readFileSync((await (await mergeDownload).path())!))
  expect(merged.getPageCount()).toBe(2)

  await page.goto('/tools/pdf-merge')
  await expect(page.getByText('files selected')).toHaveCount(0)
})

test('pdf compress strips title and author', async ({ page }) => {
  await page.goto('/tools/pdf-compress')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'titled.pdf'))
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Run' }).click()
  const download = await downloadPromise
  const doc = await PDFDocument.load(readFileSync((await download.path())!))
  expect(doc.getTitle() || '').toBe('')
  expect(doc.getAuthor() || '').toBe('')
})

test('decrypt text reports a wrong password and clears stale output', async ({ page }) => {
  await page.goto('/tools/encrypt-text')
  await page.locator('textarea').fill('secret payload')
  await page.locator('input[type=password]').fill('correct-horse')
  await page.getByRole('button', { name: 'Encrypt' }).click()
  await expect(page.locator('.out')).not.toHaveText(/^\s*$/)
  const cipher = (await page.locator('.out').innerText()).trim()
  expect(cipher.length).toBeGreaterThan(10)

  await page.goto('/tools/decrypt-text')
  await page.locator('textarea').fill(cipher)
  await page.locator('input[type=password]').fill('correct-horse')
  await page.getByRole('button', { name: 'Decrypt' }).click()
  await expect(page.locator('.out')).toContainText('secret payload')

  await page.locator('input[type=password]').fill('wrong-password')
  await page.getByRole('button', { name: 'Decrypt' }).click()
  await expect(page.getByText('Could not decrypt')).toBeVisible()
  await expect(page.locator('.out')).not.toContainText('secret payload')
})

test('markdown to pdf renders the heading text', async ({ page }) => {
  await page.goto('/tools/markdown-to-pdf')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export PDF' }).click()
  const download = await downloadPromise
  const bytes = new Uint8Array(readFileSync((await download.path())!))
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await pdfjs.getDocument({ data: bytes }).promise
  const page1 = await pdf.getPage(1)
  const content = await page1.getTextContent()
  const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
  expect(text).toContain('Bellykit')
  expect(text).not.toContain('# Bellykit')
})

test('unknown paths show a not-found page', async ({ page }) => {
  await page.goto('/this-page-does-not-exist')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await page.goto('/tools/jwt-decoder')
  await expect(page.locator('.tool-head h1')).toHaveText('JWT Decoder')
})

test('new tools produce real output', async ({ page }) => {
  await page.goto('/tools/average-calculator')
  await expect(page.locator('.out')).toContainText('4')
  await page.goto('/tools/lowercase')
  await page.locator('textarea').fill('BellyKit')
  await expect(page.locator('.out')).toContainText('bellykit')
  await page.goto('/tools/border-radius')
  await expect(page.locator('.out')).toContainText('border-radius: 16px 16px 16px 16px')
})

test('category pages exist for every category', async ({ page }) => {
  for (const cat of ['images', 'pdf', 'data', 'developer', 'text', 'design', 'files', 'utilities', 'business', 'social', 'security', 'media']) {
    await page.goto(`/${cat}`)
    await expect(page.locator('.card').first()).toBeVisible()
  }
})
