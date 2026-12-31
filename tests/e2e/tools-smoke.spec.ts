import { expect, test } from '@playwright/test'
import { TOOLS } from '../../src/catalog'

test('every catalog tool page renders a working panel', async ({ page }) => {
  test.setTimeout(300_000)
  const missing: string[] = []
  for (const tool of TOOLS) {
    await page.goto(`/tools/${tool.slug}`)
    const heading = page.locator('.tool-head h1')
    const text = await heading.textContent()
    if (text !== tool.name) missing.push(`${tool.slug}: ${text}`)
    await expect(page.getByText('Tool not found')).toHaveCount(0)
    await expect(page.locator('.page > .panel')).toBeVisible()
    const controls = page.locator('.page > .panel textarea, .page > .panel input, .page > .panel button, .page > .panel select, .page > .panel canvas, .page > .panel pre, .page > .panel svg, .page > .panel img')
    if ((await controls.count()) === 0) missing.push(`${tool.slug}: no interactive controls`)
  }
  expect(missing).toEqual([])
})
