import type { Metadata } from 'next'
import PublicBookingPage from '@/components/PublicBookingPage'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  let restaurant: { name?: string | null } | null = null

  try {
    const response = await fetch(`${STRAPI_URL}/api/marketplace/restaurants/${encodeURIComponent(slug)}`, { headers: marketplaceHeaders(), next: { revalidate: 60 } })
    restaurant = response.ok ? (await response.json()).data : null
  } catch {
    restaurant = null
  }

  const restaurantName = restaurant?.name ?? 'Restaurant'

  return {
    title: restaurantName,
    description: restaurant ? `Book a table or order from ${restaurant.name}.` : 'Restaurant on Ordevo',
    manifest: `/restaurants/${encodeURIComponent(slug)}/manifest.webmanifest`,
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
