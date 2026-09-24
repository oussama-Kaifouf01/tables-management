import type { Metadata, Viewport } from 'next'
import { Providers } from './providers'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Ordevo - The restaurant operating system that answers the phone', template: '%s | Ordevo' },
  description: 'SheAnswers handles restaurant calls, reservations, orders and inquiries 24/7. Connect voice, POS, tables, customer ordering and support with Ordevo.',
  metadataBase: new URL('https://sheanswers.com'),
  manifest: '/manifest.webmanifest',
  applicationName: 'Ordevo',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Ordevo',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f0d0b',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>
}
