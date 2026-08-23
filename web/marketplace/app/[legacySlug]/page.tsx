import { redirect } from 'next/navigation'

export default async function LegacyRestaurantPage({ params }: { params: Promise<{ legacySlug: string }> }) {
  const { legacySlug } = await params
  redirect(`/restaurants/${encodeURIComponent(legacySlug)}`)
}
