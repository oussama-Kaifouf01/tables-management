import { expect, test } from '@playwright/test'

test('loads the app shell', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })

  await expect(page).toHaveTitle(/ordevo/i)
  await expect(page.locator('#root')).not.toBeEmpty()
})
