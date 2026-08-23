import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  experimental: { optimizePackageImports: ['lucide-react'] },
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), payment=()' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }]
  },
  async redirects() {
    return [
      { source: '/:slug/orders/:orderDocumentId', destination: '/restaurants/:slug/orders/:orderDocumentId', permanent: true },
    ]
  },
}

export default nextConfig
