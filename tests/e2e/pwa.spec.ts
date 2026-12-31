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

test('home screen popup stays inside narrow phone screens', async ({ browser }) => {
  const phones = [
    { width: 390, height: 664, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
    { width: 320, height: 568, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
    { width: 360, height: 740, ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
  ]
  for (const phone of phones) {
    const context = await browser.newContext({ userAgent: phone.ua, viewport: { width: phone.width, height: phone.height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await page.goto('/')
    const button = page.getByRole('button', { name: 'Not now' })
    await expect(button).toBeVisible()
    const box = await button.boundingBox()
    expect(box).toBeTruthy()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(phone.width)
    expect(box!.y + box!.height).toBeLessThanOrEqual(phone.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.width)
    await button.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await context.close()
  }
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
  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.ready
    return document.fonts.check('16px Outfit')
  })
  expect(fontLoaded).toBe(true)
  await context.setOffline(false)
})
