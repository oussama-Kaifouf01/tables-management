import { STRAPI_BASE_URL } from '@/config/api'

export function resolvePOSImageUrl(imageUrl?: string | null): string | null {
  const value = imageUrl?.trim()
  if (!value) return null
  if (/^(https?:|data:|blob:)/i.test(value)) return value
  if (value.startsWith('/')) return `${STRAPI_BASE_URL.replace(/\/$/, '')}${value}`
  return value
}
