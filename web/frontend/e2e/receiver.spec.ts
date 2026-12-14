import { test, expect, type Page } from '@playwright/test'

async function receiver(page: Page) {
  const day = new Date().toLocaleDateString('en-CA')
  const orders = [
    { documentId: 'order-1', receiverNumber: 17, status: 'request', guest: { name: 'Mario Rossi', phone: '+39000000000' }, fulfillmentMethod: 'pickup', asap: true, date: day, time: '12:30', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), total: 13, deliveryFee: 0, preOrderItems: [{ documentId: 'line-1', quantity: 1, menuItem: { name: 'Margherita', basePrice: 10 }, selectedOptions: [{ name: 'Mozzarella', priceDelta: 3, quantity: 1 }], notes: 'No basil' }] },
    { documentId: 'order-2', receiverNumber: 18, status: 'canceled', guest: { name: 'Hidden customer' }, fulfillmentMethod: 'delivery', asap: true, date: day, time: '12:30', createdAt: new Date().toISOString(), total: 9, preOrderItems: [] },
    { documentId: 'order-3', receiverNumber: 19, status: 'request', guest: { name: 'Scheduled customer' }, fulfillmentMethod: 'delivery', asap: false, date: '2099-01-01', time: '20:00', createdAt: new Date().toISOString(), total: 20, preOrderItems: [] },
  ]
  const restaurant = { documentId: 'receiver-restaurant', name: 'Test restaurant', onboardingCompleted: true, featurePOS: true, posMode: 'order_receiver', languageCode: 'en', currency: 'EUR' }
  const device = { documentId: 'receiver-device', deviceName: 'Kitchen receiver', posType: 'order_receiver', printerConfig: {} }
  const writes: any[] = []
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    let data: unknown = []
    if (url.pathname === '/api/users/me') return route.fulfill({ json: { id: 1, email: 'test@example.com' } })
    if (url.pathname.startsWith('/api/restaurants')) data = [restaurant]
    if (url.pathname === '/api/pos/device/me') data = device
    if (url.pathname === '/api/pos/receiver/sync') data = { orders, counter: 19, device }
    if (url.pathname === '/api/pos/receiver/transition' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON()
      writes.push(body); Object.assign(orders[0], body); data = orders[0]
    }
    return route.fulfill({ json: { data } })
  })
  await page.addInitScript(({ restaurant, device }) => {
    localStorage.setItem('auth_token', 'test-token')
    localStorage.setItem('auth_user', JSON.stringify({ id: 1, email: 'test@example.com' }))
    localStorage.setItem('ordevo_pos_device', JSON.stringify(device))
    localStorage.setItem('app-store', JSON.stringify({ state: { restaurantId: restaurant.documentId, onboardingCompleted: true, featurePOS: true, posMode: 'order_receiver', languageCode: 'en' }, version: 0 }))
    localStorage.setItem('ordevo-receiver-v2', JSON.stringify({ state: { byDevice: { 'receiver-restaurant:receiver-device': { language: null, autoPrint: false, kitchen: true, customer: true, extraCopies: 0, automaticCopies: false, readyTime: true, sound: false, vibration: false, pollSeconds: 30, openingQueue: 'now', transport: 'local' } } }, version: 0 }))
  }, { restaurant, device })
  await page.goto('/terminal.html')
  await expect(page.getByRole('heading', { name: 'Order receiver', exact: true })).toBeVisible()
  return writes
}

test('receiver separates scheduled requests, keeps compact terminal statuses, and preserves numbers when searching', async ({ page }) => {
  await receiver(page)
  await expect(page.getByRole('button', { name: 'Order #17', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Order #18', exact: true })).toBeVisible()
  await expect(page.getByText('Hidden customer')).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Search orders' }).fill('Mario')
  await expect(page.getByRole('button', { name: 'Order #17', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Search orders' }).fill('')
  await page.getByRole('tab', { name: 'Scheduled', exact: true }).click()
  await expect(page.getByText('Scheduled customer')).toBeVisible()
  await expect(page.getByText('Mario Rossi')).toHaveCount(0)
})

test('acceptance sets time and destructive actions require a custom confirmation', async ({ page }) => {
  const writes = await receiver(page)
  await page.getByRole('button', { name: 'Order #17', exact: true }).click()
  await expect(page.getByText('No basil', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Decline', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Are you sure?' })).toBeVisible()
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: '30', exact: true }).click()
  await page.getByRole('button', { name: 'Accept order', exact: true }).click()
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toMatchObject({ status: 'approved', estimatedReadyMinutes: 30 })
  expect(writes[0].time).toMatch(/^\d{2}:\d{2}$/)
})

test('receiver language and theme controls update the actual screen', async ({ page }) => {
  await receiver(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Language and appearance', exact: true }).click()
  await page.getByRole('button', { name: 'Italiano', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Impostazioni ricevitore' })).toBeVisible()
  await page.getByRole('button', { name: 'Chiaro', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Fatto', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Ricevitore ordini', exact: true })).toBeVisible()
  expect(await page.locator('input[type=date], input[type=time], select').count()).toBe(0)
})

test('receiver stays usable on a small touchscreen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await receiver(page)
  expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('receiver-tablet.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Order #17', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Accept order', exact: true }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('button', { name: 'Accept order', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('receiver-mobile.png'), fullPage: true })
})

test('receiver receipts keep discounts off kitchen tickets and preserve restaurant timezone', async ({ page }) => {
  await receiver(page)
  const result = await page.evaluate(async () => {
    const receiverPath = '/src/lib/pos/receiver.ts'
    const printerPath = '/src/lib/pos/receiptPrinter.ts'
    const { receiverReceipt, receiverLocalParts } = await import(receiverPath)
    const { buildReceiptText } = await import(printerPath)
    const order = { id: 1, documentId: 'receipt-order', receiverNumber: 7, fulfillmentMethod: 'delivery', date: '2026-12-14', time: '20:00', createdAt: '2026-12-14T18:00:00Z', updatedAt: '2026-12-14T18:00:00Z', total: 12, paymentStatus: 'paid', deliveryFee: 2, discountAmount: 3, guest: { name: 'Mario', phone: '+39000' }, preOrderItems: [{ id: 1, documentId: 'item', quantity: 1, menuItem: { name: 'Pizza', basePrice: 10 }, selectedOptions: [{ name: 'Cheese', priceDelta: 3, quantity: 1 }] }] }
    const customer = receiverReceipt(order, true, 'customer')
    const kitchen = receiverReceipt(order, true, 'kitchen')
    return { text: buildReceiptText({ order: customer, receiverDetails: ['Mario'], width: '80mm', restaurant: { currency: 'EUR' } }), customerTotal: customer.orderItems.reduce((sum: number, item: any) => sum + item.unitPrice * item.quantity, 0), kitchenItems: kitchen.orderItems.map((i: any) => i.menuItem.name), local: receiverLocalParts(new Date('2026-12-14T23:30:00Z'), 'Europe/Rome') }
  })
  expect(result.customerTotal).toBe(12)
  expect(result.kitchenItems).toEqual(['Pizza'])
  expect(result.text).toContain('Discount')
  expect(result.text).toMatch(/-.*3/)
  expect(result.local).toEqual({ date: '2026-12-15', time: '00:30' })
})
