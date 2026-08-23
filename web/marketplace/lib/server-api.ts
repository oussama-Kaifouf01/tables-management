import 'server-only'

export const STRAPI_URL = (process.env.STRAPI_URL || 'https://api.sheanswers.com').replace(/\/$/, '')

export function marketplaceHeaders(): HeadersInit {
  const key = process.env.MARKETPLACE_API_KEY
  if (!key) throw new Error('MARKETPLACE_API_KEY is not configured')
  return { Accept: 'application/json', 'x-marketplace-key': key }
}
