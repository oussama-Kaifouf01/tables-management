import type { Metadata } from 'next'
import PublicBookingPage from '@/components/PublicBookingPage'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  let restaurant: { name?: string | null; logo?: { url?: string | null; formats?: Record<string, { url?: string | null }> } | null } | null = null

  try {
    const response = await fetch(`${STRAPI_URL}/api/marketplace/restaurants/${encodeURIComponent(slug)}`, { headers: marketplaceHeaders(), next: { revalidate: 60 } })
    restaurant = response.ok ? (await response.json()).data : null
  } catch {
    restaurant = null
  }

  const restaurantName = restaurant?.name ?? 'Restaurant'
  const restaurantIcon =
    restaurant?.logo?.url ||
    restaurant?.logo?.formats?.small?.url ||
    restaurant?.logo?.formats?.thumbnail?.url ||
    null

  return {
    title: restaurantName,
    description: restaurant ? `Book a table or order from ${restaurant.name}.` : 'Restaurant on Ordevo',
    manifest: `/restaurants/${encodeURIComponent(slug)}/manifest.webmanifest`,
    icons: restaurantIcon
      ? {
          icon: [{ url: restaurantIcon, sizes: '512x512', type: 'image/png' }],
          apple: [{ url: restaurantIcon, sizes: '180x180', type: 'image/png' }],
        }
      : undefined,
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: restaurantName,
    },
  }
}

export default async function RestaurantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <PublicBookingPage slug={slug} />
}
