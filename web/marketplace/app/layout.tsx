import type { Metadata } from 'next'
import { Providers } from './providers'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Ordevo — Discover restaurants near you', template: '%s | Ordevo' },
  description: 'Discover nearby restaurants, reserve a table, and order for pickup or delivery.',
  metadataBase: new URL('https://sheanswers.com'),
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>
}
