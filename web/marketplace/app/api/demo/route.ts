import { NextRequest, NextResponse } from 'next/server'
import { STRAPI_URL } from '@/lib/server-api'

export async function POST(request: NextRequest) {
  const body = await request.text()
  const upstream = await fetch(`${STRAPI_URL}/api/public/demo-requests`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Accept: 'application/json' },
    body,
    cache: 'no-store',
  })
  const response = await upstream.text()
  return new NextResponse(response, { status: upstream.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}
