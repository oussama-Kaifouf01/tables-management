import { NextRequest, NextResponse } from 'next/server'
import { STRAPI_URL } from '@/lib/server-api'

const ALLOWED = [
  /^menu$/,
  /^availability$/,
  /^order-availability$/,
  /^order-settings$/,
  /^delivery-quote$/,
  /^coupons\/validate$/,
  /^orders$/,
  /^reservations$/,
  /^orders\/[a-zA-Z0-9_-]+\/status$/,
  /^orders\/[a-zA-Z0-9_-]+\/payment-status$/,
  /^reservations\/[a-zA-Z0-9_-]+\/status$/,
]

async function proxy(request: NextRequest, pathParts: string[]) {
  const path = pathParts.join('/')
  if (!ALLOWED.some((pattern) => pattern.test(path))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const url = `${STRAPI_URL}/api/public/${path}${request.nextUrl.search}`
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer()
  const upstream = await fetch(url, {
    method: request.method,
    headers: { Accept: 'application/json', ...(body ? { 'content-type': request.headers.get('content-type') || 'application/json' } : {}) },
    body,
    cache: 'no-store',
  })
  return new NextResponse(upstream.body, { status: upstream.status, headers: { 'content-type': upstream.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' } })
}

type Context = { params: Promise<{ path: string[] }> }
export async function GET(request: NextRequest, context: Context) { return proxy(request, (await context.params).path) }
export async function POST(request: NextRequest, context: Context) { return proxy(request, (await context.params).path) }
