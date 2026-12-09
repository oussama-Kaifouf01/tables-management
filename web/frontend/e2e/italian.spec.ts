import { expect, test } from '@playwright/test'

test('Italian UI copy, dates and shared status labels follow language changes', async ({ page }) => {
  await page.goto('/login')
  const result = await page.evaluate(async () => {
    // Exercise the same modules used by the rendered app, including labels created at module load.
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { default: i18n } = await load('/src/lib/i18n.ts')
    const { translateUi } = await load('/src/lib/uiTranslation.ts')
    const { STATUS_CONFIG } = await load('/src/lib/utils/booking.ts')
    const { format } = await load('/src/lib/utils/date.ts')
    await i18n.changeLanguage('it')
    const italian = {
      checkout: translateUi('Order Summary'),
      status: STATUS_CONFIG.approved.label,
      date: format(new Date(2026, 0, 5), 'EEEE'),
      error: translateUi('Guest name is required'),
      interpolation: translateUi('Remove {{value0}}', { value0: 'Pizza' }),
    }
    await i18n.changeLanguage('en')
    return { italian, english: STATUS_CONFIG.approved.label }
  })
  expect(result.italian).toEqual({ checkout: 'Riepilogo ordine', status: 'Confermato', date: 'lunedì', error: "Il nome dell'ospite è obbligatorio", interpolation: 'Rimuovi Pizza' })
  expect(result.english).toBe('Confirmed')
})
