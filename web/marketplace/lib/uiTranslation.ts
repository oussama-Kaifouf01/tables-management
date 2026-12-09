import { useTranslation } from 'react-i18next'
import i18n from './i18n'

/** Translate UI copy using literal English keys; identifiers and user content stay untouched. */
export function translateUi(text: string, values?: Record<string, string | number>): string {
  return String(i18n.t(text, { ns: 'ui', keySeparator: false, nsSeparator: false, defaultValue: text, ...values }))
}

/** Subscribe components that use translated copy or shared translated label getters. */
export function useUiLanguage() {
  useTranslation('ui')
}
