import { NextRequest, NextResponse } from 'next/server'
import { marketplaceHeaders, STRAPI_URL } from '@/lib/server-api'

export async function GET(request: NextRequest) {
  const upstream = await fetch(`${STRAPI_URL}/api/marketplace/restaurants?${request.nextUrl.searchParams}`, {
    headers: marketplaceHeaders(), cache: 'no-store',
  })
  return new NextResponse(upstream.body, { status: upstream.status, headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=30' } })
}
