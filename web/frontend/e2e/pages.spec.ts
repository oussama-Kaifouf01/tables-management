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
            name: 'QA Restaurant',
            slug: 'qa-restaurant',
            onboardingCompleted: true,
            featurePOS: true,
            featureSheAnswers: true,
            featureCustomerPage: true,
            posMode: 'hybrid',
            languageCode: 'en',
          },
        ],
      },
    }),
  )
  await page.route('**/api/restaurants**', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            documentId: 'rest-qa',
            name: 'QA Restaurant',
            slug: 'qa-restaurant',
            onboardingCompleted: true,
            featurePOS: true,
          },
        ],
      },
    }),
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
          featureSheAnswers: true,
          featureCustomerPage: true,
          featurePOS: true,
          posMode: 'hybrid',
          languageCode: 'en',
        },
        version: 0,
      }),
    )
  })
}

test('login form shows required field errors when submitted empty', async ({ page }) => {
  await page.goto('/login', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Email is required')).toBeVisible()
  await expect(page.getByText('Password is required')).toBeVisible()
})

test('dashboard screen renders its primary heading', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
})

test('floor plan can create an area', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.route('**/api/areas**', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ json: { data: { id: 1, documentId: 'area-terrace', name: 'Terrace' } } })
    }
    return route.fulfill({ json: { data: [] } })
  })
  await page.goto('/floor-plan', { waitUntil: 'domcontentloaded' })

  await page.getByRole('button', { name: 'Default', exact: true }).click()
  await page.getByRole('button', { name: 'Add Area', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Area Name').fill('Terrace')
  const createRequest = page.waitForRequest(
    (request) => request.url().includes('/api/areas') && request.method() === 'POST',
  )
  await dialog.getByRole('button', { name: 'Add Area', exact: true }).click()

  const request = await createRequest
  expect(request.postDataJSON()).toMatchObject({ data: { name: 'Terrace' } })
  await expect(dialog).toHaveCount(0)
})

test('opening hours switches between booking, order, and delivery schedules', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.goto('/opening-hours', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Opening Hours', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delivery', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Delivery', exact: true })).toBeVisible()
})

const pageChecks = [
  { name: 'customers', path: '/customers', marker: 'Customers', role: 'heading' },
  { name: 'orders', path: '/orders', marker: 'Orders', role: 'heading' },
  { name: 'settings', path: '/settings', marker: 'Settings', role: 'heading' },
  { name: 'customer page', path: '/customer-page', marker: 'Customer Page', role: 'heading' },
  { name: 'collection orders', path: '/collections', marker: 'Collection Orders', role: 'heading' },
  { name: 'kitchen display', path: '/kitchen', marker: 'Kitchen Display', role: 'text' },
  { name: 'coupons', path: '/coupons', marker: 'Coupons', role: 'heading' },
  { name: 'SheAnswers', path: '/she-answers', marker: 'SheAnswers', role: 'heading' },
  { name: 'Ordevo Network', path: '/ordevo-network', marker: 'Ordevo Network', role: 'heading' },
]

for (const check of pageChecks) {
  test(`${check.name} screen renders its primary view`, async ({ page }) => {
    await stubAuthenticatedApp(page)
    await page.goto(check.path, { waitUntil: 'domcontentloaded' })

    const primaryView = check.role === 'heading'
      ? page.getByRole('heading', { name: check.marker, exact: true })
      : page.getByText(check.marker, { exact: true })
    await expect(primaryView).toBeVisible()
  })
}

test('platform admin workspace toggle is saved and hides restaurant navigation', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })

  await page.getByRole('button', { name: 'Platform admin workspace' }).click()
  await expect(page.getByRole('heading', { name: 'Platform Admin', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toHaveCount(0)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Platform Admin', exact: true })).toBeVisible()
})

test('platform admin organizes restaurant controls in one workspace', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.route('**/api/she-answers/admin/restaurant-agents', (route) =>
    route.fulfill({
      json: {
        data: [{
          documentId: 'rest-oldcourt',
          agentId: 'agent-oldcourt',
          name: 'Oldcourt Fresh Seafood',
          slug: 'oldcourt-fresh-seafood',
          phone: null,
          featureCustomerPage: true,
          featureSheAnswers: true,
          featurePOS: true,
          acceptAsapOrders: true,
          onlinePaymentsEnabled: true,
          onlinePaymentProvider: 'stripe',
        }],
      },
    }),
  )
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Platform admin workspace' }).click()

  await expect(page.getByRole('button', { name: 'Restaurants' })).toBeVisible()
  await expect(page.getByText('Oldcourt Fresh Seafood', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Onboard restaurant' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Duplicate' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Orders', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Diagnosis', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Restaurant profile' })).toBeVisible()
  await expect(page.getByText('ASAP orders', { exact: true })).toBeVisible()
})

test('users without platform access stay in the restaurant workspace', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.route('**/api/she-answers/admin/restaurant-agents', (route) =>
    route.fulfill({ status: 403, json: { error: { message: 'Platform admin only.' } } }),
  )
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Platform admin workspace' })).toHaveCount(0)
})

test('Call History keeps caller ID separate from contact numbers and withheld callers', async ({ page }) => {
  await stubAuthenticatedApp(page)
  await page.route('**/api/restaurants/me**', (route) => route.fulfill({ json: { data: [{ documentId: 'rest-qa', name: 'QA Restaurant', slug: 'qa', onboardingCompleted: true, featureSheAnswers: true, elevenlabsAgentId: 'agent-qa' }] } }))
  const start = Math.floor(Date.now() / 1000)
  await page.route('**/api/she-answers/conversations?**', (route) => route.fulfill({ json: { data: { conversations: [
    { conversation_id: 'conv-one', start_time_unix_secs: start, call_duration_secs: 60, call_successful: 'success', callerIdentityVersion: 1, phoneNumber: '+391111111111', linkedOrder: { documentId: 'order-one', guestName: 'Test guest', guestPhone: '+392222222222' } },
    { conversation_id: 'conv-two', start_time_unix_secs: start - 60, call_duration_secs: 60, call_successful: 'success', callerIdentityVersion: 1, phoneNumber: null, linkedOrder: { documentId: 'order-two', guestName: 'Test guest', guestPhone: '+393333333333' } },
  ] } } }))
  await page.goto('/she-answers')
  await page.getByRole('button', { name: 'Conversations', exact: true }).click()
  await expect(page.getByText('+391111111111', { exact: true })).toBeVisible()
  await expect(page.getByText('Unavailable', { exact: true })).toBeVisible()
  await expect(page.getByText('+392222222222', { exact: true })).toHaveCount(0)
  await expect(page.getByText('+393333333333', { exact: true })).toHaveCount(0)
})

test('Orders shows caller ID and an alternative customer contact separately', async ({ page }) => {
  await stubAuthenticatedApp(page)
  const now = new Date()
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  await page.route('**/api/customer-orders**', (route) => route.fulfill({ json: { data: [{ documentId: 'order-identity', date, time: '12:00', dateTime: now.toISOString(), status: 'request', source: 'she_answers', fulfillmentMethod: 'pickup', guest: { name: 'Identity Test', phone: '+392222222222' }, metadata: { sheAnswersCall: { version: 1, conversationId: 'conv-identity', callerId: '+391111111111', contactPhone: '+392222222222', status: 'verified' } }, preOrderItems: [] }] } }))
  await page.route('**/api/she-answers/conversations?**', (route) => route.fulfill({ json: { data: { conversations: [] } } }))
  await page.goto('/orders')
  await expect(page.getByText('Caller ID: +391111111111', { exact: true })).toBeVisible()
  await expect(page.getByText('Contact: +392222222222', { exact: true })).toBeVisible()
})
