import { expect, test, type Page } from '@playwright/test'

async function stubAuthenticatedApp(page: Page) {
  await page.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } })
    return route.fulfill({ json: { data: {} } })
  })
  await page.route('**/api/users/me', (route) =>
    route.fulfill({ json: { id: 1, username: 'qa', email: 'qa@example.com' } }),
  )
  await page.route('**/api/restaurants/me', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            documentId: 'rest-qa',
            onboardingCompleted: true,
            featurePOS: true,
            featureSheAnswers: false,
            featureCustomerPage: false,
            posMode: 'hybrid',
            languageCode: 'en',
          },
        ],
      },
    }),
  )
  await page.route('**/api/restaurants**', (route) =>
    route.fulfill({ json: { data: [{ documentId: 'rest-qa', onboardingCompleted: true, featurePOS: true }] } }),
  )

  await page.goto('/vite.svg', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.setItem('auth_token', 'qa-token')
    localStorage.setItem('auth_user', JSON.stringify({ id: 1, username: 'qa', email: 'qa@example.com' }))
    localStorage.setItem(
      'app-store',
      JSON.stringify({
        state: {
          restaurantId: 'rest-qa',
          onboardingCompleted: true,
          sidebarCollapsed: false,
          featureSheAnswers: false,
          featureCustomerPage: false,
          featurePOS: true,
          posMode: 'hybrid',
          languageCode: 'en',
        },
        version: 0,
      }),
    )
    localStorage.setItem(
      'theme-store',
      JSON.stringify({
        state: { mode: 'dark' },
        version: 0,
      }),
    )
  })
}

test('topbar theme toggle switches and persists light mode', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })

  await expect(page.getByLabel('Switch to light mode')).toBeVisible()
  await page.getByLabel('Switch to light mode').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByLabel('Switch to dark mode')).toBeVisible()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
