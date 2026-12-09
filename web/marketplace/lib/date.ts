import { format as dateFormat } from 'date-fns'
import { it, enUS, fr, es, de, ar } from 'date-fns/locale'
import i18n from './i18n'

export function format(date: Parameters<typeof dateFormat>[0], pattern: string): string {
  const locales = { it, en: enUS, fr, es, de, ar }
  const language = (i18n.resolvedLanguage || i18n.language || 'en').split('-')[0] as keyof typeof locales
  return dateFormat(date, pattern, { locale: locales[language] ?? enUS })
}
