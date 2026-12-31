import { expect, test } from '@playwright/test'

test('mobile install popup explains the home screen steps and stays dismissed', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: /home screen/i })).toBeVisible()
  await expect(page.getByText('On iPhone or iPad, tap Share, then Add to Home Screen.')).toBeVisible()
  await page.getByRole('button', { name: 'Not now' }).click()
  await page.goto('/tools')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await context.close()
})

test('desktop does not show the home screen popup', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: /home screen/i })).toHaveCount(0)
})

test('a loaded app shell and a tool route still open offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.goto('/tools/json-formatter')
  await expect(page.getByRole('heading', { name: /JSON Formatter/i })).toBeVisible()
  await context.setOffline(false)
})
