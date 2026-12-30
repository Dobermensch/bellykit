import { expect, test } from '@playwright/test'
import { TOOLS } from '../../src/catalog'

test('every catalog tool page renders', async ({ page }) => {
  test.setTimeout(180_000)
  const missing: string[] = []
  for (const tool of TOOLS) {
    await page.goto(`/tools/${tool.slug}`)
    const heading = page.locator('.tool-head h1')
    const text = await heading.textContent()
    if (text !== tool.name) missing.push(`${tool.slug}: ${text}`)
    await expect(page.getByText('Tool not found')).toHaveCount(0)
  }
  expect(missing).toEqual([])
})
