import { NextResponse } from 'next/server'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const upstream = await fetch(`${STRAPI_URL}/api/marketplace/restaurants/${encodeURIComponent(slug)}`, {
    headers: marketplaceHeaders(), cache: 'no-store',
  })
  return new NextResponse(upstream.body, { status: upstream.status, headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=30' } })
}
