import { expect, test, type Page } from '@playwright/test'

const qaTables = [
  { id: 1, documentId: 'table-1', name: 'Walk In 1', seatsMax: 4, area: { name: 'Main' } },
  { id: 2, documentId: 'table-2', name: 'Walk In 2', seatsMax: 2, area: { name: 'Main' } },
]

const qaCategories = [
  { id: 1, documentId: 'cat-food', name: 'Food', sortOrder: 1 },
  { id: 2, documentId: 'cat-drinks', name: 'Drinks', sortOrder: 2 },
]

const qaItems = [
  {
    id: 1,
    documentId: 'item-burger',
    name: 'Burger',
    description: 'Seeded item',
    basePrice: 12,
    taxClass: 'standard',
    prepStation: 'kitchen',
    isAvailable: true,
    stockTracking: false,
    stockCount: null,
    imageUrl: null,
    deleted: false,
    sortOrder: 1,
    category: { id: 1, documentId: 'cat-food', name: 'Food', sortOrder: 1 },
    variants: [],
    modifiers: [],
  },
  {
    id: 2,
    documentId: 'item-water',
    name: 'Water',
    description: 'Seeded item',
    basePrice: 3,
    taxClass: 'zero',
    prepStation: 'bar',
    isAvailable: true,
    stockTracking: false,
    stockCount: null,
    imageUrl: null,
    deleted: false,
    sortOrder: 2,
    category: { id: 2, documentId: 'cat-drinks', name: 'Drinks', sortOrder: 2 },
    variants: [],
    modifiers: [],
  },
]

async function stubApi(page: Page, posMode: 'integrated' | 'standalone' | 'hybrid' = 'hybrid') {
  await page.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } })
    return route.fulfill({ status: 503, json: { error: { message: 'offline test' } } })
  })
  await page.route('**/api/users/me', (route) => route.fulfill({ json: { id: 1, username: 'qa', email: 'qa@example.com' } }))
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
            posMode,
            languageCode: 'en',
          },
        ],
      },
    }),
  )
  await page.route('**/api/restaurants**', (route) =>
    route.fulfill({ json: { data: [{ documentId: 'rest-qa', onboardingCompleted: true, featurePOS: true, posMode }] } }),
  )
  await page.route('**/api/tables**', (route) => route.fulfill({ json: { data: qaTables } }))
  await page.route('**/api/menu-categories**', (route) => route.fulfill({ json: { data: qaCategories } }))
  await page.route('**/api/menu-items**', (route) => route.fulfill({ json: { data: qaItems } }))
  await page.route('**/api/table-combinations**', (route) => route.fulfill({ json: { data: [] } }))
  await page.route('**/api/pos/day-sessions/**', (route) =>
    route.fulfill({ json: { data: { documentId: 'day-qa', date: new Date().toISOString().slice(0, 10), status: 'open', openedAt: new Date().toISOString(), closedAt: null } } }),
  )
  await page.route('**/api/pos/orders**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { data: [] } })
    return route.fulfill({ status: 503, json: { error: { message: 'offline test' } } })
  })
}

async function seedApp(
  page: Page,
  posMode: 'integrated' | 'standalone' | 'hybrid' = 'hybrid',
  coversEnabled = true,
  orderTypePrefs: Record<string, unknown> | null = null,
  destination = '/terminal.html',
) {
  await page.goto('/vite.svg', { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ mode, covers, restaurantPrefs }) => {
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
          posMode: mode,
          languageCode: 'en',
        },
        version: 0,
      }),
    )
    localStorage.setItem(
      'ui-store',
      JSON.stringify({
        state: {
          posTab: 'tables',
          posSelectedTableDocumentId: null,
          posMenuSelectedCategoryId: null,
        },
        version: 0,
      }),
    )
    localStorage.setItem(
      'pos-preferences-store',
      JSON.stringify({
        state: {
          coversEnabled: covers,
          restaurantPreferences: restaurantPrefs ? { 'rest-qa': restaurantPrefs } : {},
        },
        version: 0,
      }),
    )
  }, { mode: posMode, covers: coversEnabled, restaurantPrefs: orderTypePrefs })
  await page.evaluate(
    async ({ tables, categories, items }) => {
      const { db } = await import('/src/lib/db/database.ts')
      await db.floorTables.clear()
      await db.menuCategories.clear()
      await db.menuItems.clear()
      await db.posOrders.clear()
      await db.syncQueue.clear()
      await db.floorTables.bulkPut(tables)
      await db.menuCategories.bulkPut(categories)
      await db.menuItems.bulkPut(items)
    },
    { tables: qaTables, categories: qaCategories, items: qaItems },
  )
  await page.goto(destination, { waitUntil: 'domcontentloaded' })
}

test('POS-only bundle opens without the portal navigation', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone', true, null, '/terminal.html')

  await expect(page.getByTestId('pos-workspace')).toBeVisible()
  await expect(page.getByText('Counter Sale', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /dashboard/i })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /bookings/i })).toHaveCount(0)
})

test('counter sale keeps checkout available for an unsynced local draft', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await seedApp(page, 'hybrid')

  await expect(page.getByRole('button', { name: /counter sale/i })).toBeVisible()

  await page.getByRole('button', { name: /counter sale/i }).click()
  await expect(page.getByText('Counter Sale', { exact: true })).toBeVisible()
  await page.locator('button', { hasText: 'Burger' }).click()

  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const order = (await db.posOrders.toArray())[0]
    return { dirty: order?.localDraftDirty, queued: await db.syncQueue.count() }
  })).toEqual({ dirty: true, queued: 0 })
  await expect(page.locator('[role="button"][aria-pressed="true"]', { hasText: 'Burger' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Submit/i })).toBeEnabled()
})

test('standalone POS completes and queues a cash sale fully offline', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone')
  await page.locator('button', { hasText: 'Burger' }).click()
  await page.getByRole('button', { name: /Submit/i }).click()
  await expect(page.getByRole('button', { name: 'Pay', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Pay', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Checkout' })).toHaveCount(0)

  await expect.poll(async () => page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const order = (await db.posOrders.toArray())[0]
    const queued = await db.syncQueue.orderBy('createdAt').toArray()
    return {
      status: order?.status,
      paymentStatus: order?.payments?.[0]?.status,
      paths: queued.map((op: any) => op.path),
    }
  })).toEqual({
    status: 'paid',
    paymentStatus: 'completed',
    paths: ['/api/pos/orders', '/api/pos-order-items', '/api/pos/payments'],
  })
})

test('mobile POS does not create horizontal page overflow', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApp(page, 'hybrid')

  await expect(page.getByRole('button', { name: /counter sale/i })).toBeVisible()

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
  }))

  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewportWidth)
})

test('standalone POS opens directly as a counter terminal without tables', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone')

  await expect(page.getByTestId('pos-workspace')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Terminal$/ })).toHaveCount(0)
  await expect(page.getByText('Counter Sale', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /counter sale/i })).toHaveCount(0)
  await expect(page.getByText('Walk In 1')).toHaveCount(0)
  await expect(page.locator('button', { hasText: 'Burger' })).toBeVisible()
})

test('POS highlights the newly added line instead of the first line', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone')

  await page.locator('button', { hasText: 'Burger' }).click()
  await page.getByRole('button', { name: 'Drinks', exact: true }).click()
  await page.locator('button', { hasText: 'Water' }).click()

  await expect(page.locator('[role="button"][aria-pressed="true"]', { hasText: 'Water' })).toBeVisible()
  await expect(page.locator('[role="button"][aria-pressed="false"]', { hasText: 'Burger' })).toBeVisible()
})

test('standalone POS can enter fullscreen terminal mode', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone')

  const workspace = page.getByTestId('pos-workspace')
  await expect(workspace).toHaveAttribute('data-pos-fullscreen', 'false')

  await page.getByRole('button', { name: /enter pos fullscreen/i }).click()

  await expect(workspace).toHaveAttribute('data-pos-fullscreen', 'true')
  await expect(page.getByText('Counter Sale', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /exit pos fullscreen/i })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'POS System' })).toHaveCount(0)
  await expect(page.getByText('Standalone POS')).toHaveCount(0)
  await expect(page.getByText('Counter terminal')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Terminal$/ })).toHaveCount(0)
  await expect(page.locator('button', { hasText: 'Burger' })).toBeVisible()

  await page.getByRole('button', { name: /exit pos fullscreen/i }).click()
  await expect(workspace).toHaveAttribute('data-pos-fullscreen', 'false')
})

test('POS categories render as colored controls without a horizontal scroller', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await seedApp(page, 'hybrid')

  await page.getByRole('button', { name: /counter sale/i }).click()

  const rail = page.getByTestId('pos-category-rail')
  await expect(rail).toBeVisible()
  await expect(page.getByRole('button', { name: /^Food$/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^Food$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Drinks$/ })).toBeVisible()

  const overflowX = await rail.evaluate((el) => getComputedStyle(el).overflowX)
  expect(overflowX).toBe('hidden')

  const foodSwatchColor = await page
    .getByRole('button', { name: /^Food$/ })
    .locator('span')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(foodSwatchColor).not.toBe('rgba(0, 0, 0, 0)')
})

test('POS can open orders without defining covers', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await seedApp(page, 'hybrid', false)

  await page.getByRole('button', { name: /counter sale/i }).click()
  await expect(page.getByRole('button', { name: /^Open order$/ })).toBeVisible()
  await expect(page.getByText(/covers/i)).toHaveCount(0)

  await page.getByRole('button', { name: /^Open order$/ }).click()
  const covers = await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const orders = await db.posOrders.toArray()
    return orders[0]?.covers ?? null
  })
  expect(covers).toBeNull()
})

test('POS focuses clicked order items and edits quantity and notes', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone')
  await page.evaluate(async () => {
    const { usePOSPreferencesStore } = await import('/src/lib/store/usePOSPreferencesStore.ts')
    usePOSPreferencesStore.getState().setInputMode('touchscreen')
  })

  await page.locator('button', { hasText: 'Burger' }).click()

  await expect(page.getByLabel('Visual keyboard')).toHaveCount(0)
  await page.getByLabel('Increase item quantity').click()
  await expect(page.locator('[data-pos-order-row]', { hasText: 'Burger' })).toContainText('2×')
  await page.getByRole('button', { name: 'Edit note for Burger', exact: true }).click()
  await expect(page.getByPlaceholder('Add kitchen note...')).toBeVisible()

  const keyboard = page.getByLabel('Visual keyboard')
  await expect(keyboard).toBeVisible()

  await keyboard.getByRole('button', { name: 'Shift', exact: true }).click()
  await keyboard.getByRole('button', { name: 'N', exact: true }).click()
  await keyboard.getByRole('button', { name: 'O', exact: true }).click()
  await keyboard.getByRole('button', { name: 'Space', exact: true }).click()
  await keyboard.getByRole('button', { name: 'O', exact: true }).click()
  await keyboard.getByRole('button', { name: 'N', exact: true }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: /Submit/i }).click()
  await page.getByRole('button', { name: 'Pay', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Checkout' })).toHaveCount(0)

  const editedItem = await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const orders = await db.posOrders.toArray()
    const item = orders[0]?.orderItems?.[0]
    const queuedCreate = await db.syncQueue
      .filter((op: any) => op.tempId === item?.documentId && op.method === 'POST' && op.path === '/api/pos-order-items')
      .first()
    return {
      quantity: item?.quantity ?? null,
      notes: item?.notes ?? null,
      queuedQuantity: (queuedCreate?.body as any)?.data?.quantity ?? null,
      queuedNotes: (queuedCreate?.body as any)?.data?.notes ?? null,
    }
  })

  expect(editedItem).toEqual({
    quantity: 2,
    notes: 'NO ON',
    queuedQuantity: 2,
    queuedNotes: 'NO ON',
  })
})

test('POS can expose editable order type options per restaurant', async ({ page }) => {
  await stubApi(page, 'standalone')
  await seedApp(page, 'standalone', true, {
    orderTypeToggleEnabled: true,
    orderTypeOptions: [
      { key: 'dine_in', label: 'A table', enabled: true },
      { key: 'takeaway', label: 'Emporte', enabled: true },
      { key: 'glovo', label: 'Delivery app', enabled: true },
    ],
  })

  await expect(page.getByRole('button', { name: 'A table' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Emporte' })).toBeVisible()
  await page.getByRole('button', { name: 'Delivery app' }).click()
  await page.getByRole('button', { name: /^Open order/ }).click()

  const orderMeta = await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const orders = await db.posOrders.toArray()
    const order = orders[0]
    return {
      serviceMode: order?.serviceMode ?? null,
      notes: order?.notes ?? null,
    }
  })

  expect(orderMeta).toEqual({
    serviceMode: 'takeaway',
    notes: 'Order type: Delivery app',
  })
})

test('menu availability toggle preserves category data locally', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await page.route('**/api/pos/menu-items/item-burger/availability', (route) =>
    route.fulfill({
      json: {
        data: {
          ...qaItems[0],
          isAvailable: false,
          category: null,
          variants: undefined,
          modifiers: undefined,
        },
      },
    }),
  )
  await seedApp(page, 'hybrid')

  await page.getByRole('button', { name: /^Menu$/ }).click()
  await page.getByRole('button', { name: /^Food$/ }).click()
  await expect(page.getByText('Burger', { exact: true })).toBeVisible()

  await page.getByRole('switch', { name: 'Burger availability' }).click()

  await expect(page.getByText('Burger', { exact: true })).toBeVisible()
  await expect(page.getByText('Unavailable')).toBeVisible()

  const burger = await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    return db.menuItems.get('item-burger')
  })
  expect(burger?.isAvailable).toBe(false)
  expect(burger?.category?.documentId).toBe('cat-food')
})

test('deleting a menu category keeps its items uncategorized', async ({ page }) => {
  await stubApi(page, 'hybrid')
  await page.route('**/api/menu-categories/cat-food', (route) => route.fulfill({ status: 204 }))
  await seedApp(page, 'hybrid')

  await page.getByRole('button', { name: /^Menu$/ }).click()
  await page.getByRole('button', { name: 'Delete category Food' }).click()
  const deleteDialog = page.getByRole('dialog', { name: 'Delete Category' })
  await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(deleteDialog).toHaveCount(0)

  const state = await page.evaluate(async () => {
    const { db } = await import('/src/lib/db/database.ts')
    const burger = await db.menuItems.get('item-burger')
    const category = await db.menuCategories.get('cat-food')
    return {
      categoryExists: !!category,
      burgerExists: !!burger,
      burgerCategory: burger?.category ?? null,
    }
  })

  expect(state).toEqual({
    categoryExists: false,
    burgerExists: true,
    burgerCategory: null,
  })
})

test('integrated POS hides counter sales and keeps table flow', async ({ page }) => {
  await stubApi(page, 'integrated')
  await seedApp(page, 'integrated')

  await expect(page.getByRole('button', { name: /tables/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /counter sale/i })).toHaveCount(0)
  await expect(page.getByText('Walk In 1')).toBeVisible()
})
