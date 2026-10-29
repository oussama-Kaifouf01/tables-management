import { expect, test, type Page } from '@playwright/test'

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function bookingForToday() {
  const date = todayKey()
  return {
    id: 101,
    documentId: 'booking-no-table',
    bookosId: 'booking-no-table',
    date,
    time: '19:00',
    dateTime: `${date}T19:00:00.000Z`,
    endDateTime: `${date}T21:00:00.000Z`,
    people: 3,
    duration: 120,
    status: 'approved',
    source: 'phone',
    languageCode: 'en',
    metadata: {},
    sendNotification: false,
    seenByRestaurant: true,
    activityAt: `${date}T19:00:00.000Z`,
    guest: {
      name: 'No Table Guest',
      email: '',
      phone: '',
      notificationSms: false,
      notificationEmail: false,
    },
    bookingTables: [],
    bookingCustomFields: [],
    comments: [],
    createdAt: `${date}T12:00:00.000Z`,
    updatedAt: `${date}T12:00:00.000Z`,
  }
}

async function stubBookingOnlyApi(page: Page) {
  const booking = bookingForToday()

  await page.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } })
    return route.fulfill({ status: 503, json: { error: { message: 'offline test' } } })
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
            featurePOS: false,
            featureSheAnswers: false,
            featureCustomerPage: false,
            posMode: 'standalone',
            languageCode: 'en',
          },
        ],
      },
    }),
  )
  await page.route('**/api/restaurants**', (route) =>
    route.fulfill({ json: { data: [{ documentId: 'rest-qa', onboardingCompleted: true, featurePOS: false }] } }),
  )
  await page.route('**/api/areas**', (route) => route.fulfill({ json: { data: [] } }))
  await page.route('**/api/tables**', (route) => route.fulfill({ json: { data: [] } }))
  await page.route('**/api/opening-hours**', (route) => route.fulfill({ json: { data: [] } }))
  await page.route('**/api/bookings**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [booking] } })
    return route.fulfill({ status: 503, json: { error: { message: 'offline test' } } })
  })
}

async function seedBookingOnlyApp(page: Page) {
  const date = todayKey()
  await page.goto('/vite.svg', { waitUntil: 'domcontentloaded' })
  await page.evaluate((timelineDate) => {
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
          featurePOS: false,
          posMode: 'standalone',
          languageCode: 'en',
        },
        version: 0,
      }),
    )
    localStorage.setItem(
      'ui-store',
      JSON.stringify({
        state: {
          bookingsView: 'timeline',
          bookingsTimelineDate: timelineDate,
          bookingsListFrom: timelineDate,
          bookingsListTo: timelineDate,
          bookingsCalendarMonth: timelineDate.slice(0, 8) + '01',
        },
        version: 0,
      }),
    )
  }, date)
  await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    await db.bookings.clear()
    await db.syncQueue.clear()
  })
}

test('booking timeline works without configured tables or areas', async ({ page }) => {
  await stubBookingOnlyApi(page)
  await seedBookingOnlyApp(page)

  await page.goto('/bookings', { waitUntil: 'domcontentloaded' })

  await expect(page.getByText('Reservations', { exact: true })).toBeVisible()
  await expect(page.getByText('No Table Guest')).toHaveCount(2)
  await expect(page.getByText('Table', { exact: true })).toHaveCount(0)
  await expect(page.getByText('No reservations for this view.')).toHaveCount(0)
})

test('booking page does not create mobile horizontal overflow', async ({ page }) => {
  await stubBookingOnlyApi(page)
  await seedBookingOnlyApp(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/bookings', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Reservations', { exact: true })).toBeVisible()

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
  }))

  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewportWidth)
})

test('new reservation is saved locally and queued for synchronization', async ({ page }) => {
  await stubBookingOnlyApi(page)
  await seedBookingOnlyApp(page)
  await page.goto('/bookings', { waitUntil: 'domcontentloaded' })

  await page.getByRole('button', { name: 'New Booking' }).click()
  await page.getByLabel('Guest Name').fill('UAT Guest')
  await page.getByRole('button', { name: 'Create Booking' }).click()

  await expect.poll(async () => page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const booking = (await db.bookings.toArray()).find((item) => item.guest?.name === 'UAT Guest')
    const queued = (await db.syncQueue.toArray()).find((item) => item.path === '/api/bookings')
    return Boolean(booking && queued && (queued.body as any)?.data?.guest?.name === 'UAT Guest')
  })).toBe(true)
  await expect(page.getByRole('heading', { name: 'New Booking' })).toHaveCount(0)
})
