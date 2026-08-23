import type { Metadata } from 'next'
import PublicBookingPage from '@/components/PublicBookingPage'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const response = await fetch(`${STRAPI_URL}/api/marketplace/restaurants/${encodeURIComponent(slug)}`, { headers: marketplaceHeaders(), next: { revalidate: 60 } })
  const restaurant = response.ok ? (await response.json()).data : null
  return { title: restaurant?.name ?? 'Restaurant', description: restaurant ? `Book a table or order from ${restaurant.name}.` : 'Restaurant on Ordevo' }
}

export default async function RestaurantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <PublicBookingPage slug={slug} />
}
