import { STRAPI_URL } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params
  if (!/^[a-zA-Z0-9_-]+$/.test(documentId)) return new Response('Invalid order', { status: 400 })
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      let last = ''
      let closed = false
      const close = () => { if (!closed) { closed = true; controller.close() } }
      request.signal.addEventListener('abort', close)
      while (!closed) {
        try {
          const response = await fetch(`${STRAPI_URL}/api/public/orders/${documentId}/status`, { cache: 'no-store' })
          if (response.ok) {
            const payload = await response.text()
            if (payload !== last) { last = payload; controller.enqueue(encoder.encode(`data: ${payload}\n\n`)) }
          }
        } catch { controller.enqueue(encoder.encode(': keepalive\n\n')) }
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
    },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' } })
}
