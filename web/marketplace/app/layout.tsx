import type { Metadata } from 'next'
import { Providers } from './providers'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Ordevo — The restaurant operating system that answers the phone', template: '%s | Ordevo' },
  description: 'SheAnswers handles restaurant calls, reservations, orders and inquiries 24/7. Connect voice, POS, tables, customer ordering and support with Ordevo.',
  metadataBase: new URL('https://sheanswers.com'),
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>
}
