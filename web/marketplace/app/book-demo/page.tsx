import type { Metadata } from 'next'
import { Check } from 'lucide-react'
import { MarketingHeader } from '@/components/MarketingHeader'
import { MarketingFooter } from '@/components/MarketingFooter'
import { DemoRequestForm } from '@/components/DemoRequestForm'

export const metadata: Metadata = { title: 'Book a demo', description: 'Talk with Ordevo about SheAnswers and your restaurant operations.' }

export default function BookDemoPage() {
  return <main className="min-h-screen bg-[#0f0d0b] text-[#f0ebe4]"><MarketingHeader/><section className="px-4 py-16 sm:px-6 lg:py-24"><div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[.8fr_1.2fr]"><div className="lg:sticky lg:top-28 lg:self-start"><p className="text-sm font-bold uppercase tracking-[.2em] text-[#e8a838]">Book a personal demo</p><h1 className="mt-5 font-display text-5xl font-bold leading-tight">See SheAnswers handle your restaurant’s real calls.</h1><p className="mt-6 text-lg leading-8 text-[#a89e93]">Tell us about your restaurant and we’ll arrange a conversation focused on your menu, reservations, orders and day-to-day workflow.</p><ul className="mt-8 space-y-4">{['A demo based on your restaurant','Clear module and pricing recommendation','No obligation and no surprise activation','Help planning setup and launch'].map(item=><li key={item} className="flex gap-3"><Check className="h-5 w-5 shrink-0 text-[#7a9e7e]"/>{item}</li>)}</ul></div><DemoRequestForm/></div></section><MarketingFooter/></main>
}
