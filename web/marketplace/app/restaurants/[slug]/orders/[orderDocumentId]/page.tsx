import type { Metadata } from 'next'
import PublicBookingPage from '@/components/PublicBookingPage'

export async function generateMetadata({ params }: { params: Promise<{ slug: string; orderDocumentId: string }> }): Promise<Metadata> {
  const { slug } = await params

  return {
    title: 'Order status',
    manifest: `/restaurants/${encodeURIComponent(slug)}/manifest.webmanifest`,
  }
}

export default async function OrderPage({ params }: { params: Promise<{ slug: string; orderDocumentId: string }> }) {
  const { slug, orderDocumentId } = await params
  return <PublicBookingPage slug={slug} orderDocumentId={orderDocumentId} />
}
