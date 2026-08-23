import PublicBookingPage from '@/components/PublicBookingPage'
export default async function OrderPage({ params }: { params: Promise<{ slug: string; orderDocumentId: string }> }) {
  const { slug, orderDocumentId } = await params
  return <PublicBookingPage slug={slug} orderDocumentId={orderDocumentId} />
}
