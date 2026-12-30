import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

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

test('favorites and recently used persist', async ({ page }) => {
  await page.goto('/tools/word-counter')
  await page.getByRole('button', { name: 'Add favorite' }).click()
  await page.goto('/')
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
      await page.getByRole('button', { name: 'Generate' }).click()
      await expect(page.locator('.out')).not.toHaveText('')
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
      await expect(page.getByRole('button', { name: 'Export WAV' })).toBeVisible()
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

  await page.goto('/tools/pdf-merge')
  await page.locator('input[type=file]').setInputFiles([join(fixtures, 'one.pdf'), join(fixtures, 'one.pdf')])
  const pdfDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Merge' }).click()
  expect((await pdfDownload).suggestedFilename()).toBe('merged.pdf')
})

test('zip create and file hash', async ({ page }) => {
  await page.goto('/tools/zip-create')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'data.json'))
  const zipDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Create ZIP' }).click()
  expect((await zipDownload).suggestedFilename()).toBe('archive.zip')

  await page.goto('/tools/file-hash')
  await page.locator('input[type=file]').setInputFiles(join(fixtures, 'data.json'))
  await page.getByRole('button', { name: 'Hash' }).click()
  await expect(page.locator('.out')).toContainText('SHA-256')
})

test('category pages exist for every category', async ({ page }) => {
  for (const cat of ['images', 'pdf', 'data', 'developer', 'text', 'design', 'files', 'utilities', 'business', 'social', 'security', 'media']) {
    await page.goto(`/${cat}`)
    await expect(page.locator('.card').first()).toBeVisible()
  }
})
