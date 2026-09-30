import { NextResponse } from 'next/server'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

type ManifestRestaurant = {
  name?: string | null
  logo?: {
    url?: string | null
    formats?: Record<string, { url?: string | null }>
  } | null
}

function humanizeSlug(slug: string) {
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase()) || 'Restaurant'
}

function shortName(name: string) {
  return name.length > 18 ? `${name.slice(0, 17).trim()}...` : name
}

async function getRestaurant(slug: string): Promise<ManifestRestaurant | null> {
  try {
    const response = await fetch(`${STRAPI_URL}/api/marketplace/restaurants/${encodeURIComponent(slug)}`, {
      headers: marketplaceHeaders(),
      next: { revalidate: 300 },
    })

    if (!response.ok) return null
    const body = await response.json()
    return body?.data ?? null
  } catch {
    return null
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const restaurant = await getRestaurant(slug)
  const restaurantName = restaurant?.name?.trim() || humanizeSlug(slug)
  const encodedSlug = encodeURIComponent(slug)
  const restaurantUrl = `/restaurants/${encodedSlug}`
  const restaurantIcon =
    restaurant?.logo?.url ||
    restaurant?.logo?.formats?.small?.url ||
    restaurant?.logo?.formats?.thumbnail?.url ||
    null
  const icons = restaurantIcon
    ? [
        {
          src: restaurantIcon,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: restaurantIcon,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ]
    : [
        {
          src: '/icons/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: '/icons/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
        },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ]

  return NextResponse.json(
    {
      id: restaurantUrl,
      name: `${restaurantName} Ordering`,
      short_name: shortName(restaurantName),
      description: `Order collection or delivery from ${restaurantName}.`,
      start_url: restaurantUrl,
      scope: restaurantUrl,
      display: 'standalone',
      background_color: '#0f0d0b',
      theme_color: '#0f0d0b',
      orientation: 'portrait-primary',
      categories: ['food', 'shopping'],
      icons,
      shortcuts: [
        {
          name: 'Order now',
          short_name: 'Order',
          description: `Start an order from ${restaurantName}.`,
          url: restaurantUrl,
          icons: [
            {
              src: restaurantIcon || '/icons/icon-192.png',
              sizes: restaurantIcon ? 'any' : '192x192',
              ...(restaurantIcon ? {} : { type: 'image/png' }),
            },
          ],
        },
      ],
    },
    {
      headers: {
        'Content-Type': 'application/manifest+json',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
      },
    },
  )
}
