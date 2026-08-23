'use client'
import Link from 'next/link'
import { Menu, UtensilsCrossed, X } from 'lucide-react'
import { useState } from 'react'

export function MarketingHeader() {
  const [open, setOpen] = useState(false)
  const links = [['Products', '/#products'], ['Pricing', '/#pricing'], ['How it works', '/#how-it-works'], ['About us', '/about'], ['Find restaurants', '/restaurants']]
  return <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0f0d0b]/90 backdrop-blur-xl"><div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6"><Link href="/" className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8a838]/15"><UtensilsCrossed className="h-5 w-5 text-[#e8a838]" /></span><span className="font-display text-xl font-semibold">Ordevo</span></Link><nav className="hidden items-center gap-7 lg:flex">{links.map(([label, href]) => <Link key={href} href={href} className="text-sm text-[#a89e93] transition hover:text-white">{label}</Link>)}</nav><div className="hidden items-center gap-3 sm:flex"><a href="https://app.sheanswers.com" className="px-3 py-2 text-sm text-[#a89e93] hover:text-white">Sign in</a><Link href="/book-demo" className="rounded-xl bg-[#e8a838] px-5 py-2.5 text-sm font-bold text-[#1a1714]">Book a demo</Link></div><button aria-label="Toggle navigation" onClick={() => setOpen(!open)} className="rounded-lg border border-white/10 p-2 sm:hidden">{open ? <X /> : <Menu />}</button></div>{open && <nav className="border-t border-white/10 bg-[#171411] px-4 py-4 sm:hidden">{links.map(([label, href]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="block border-b border-white/5 py-3 text-sm">{label}</Link>)}<Link href="/book-demo" className="mt-4 block rounded-xl bg-[#e8a838] px-5 py-3 text-center font-bold text-[#1a1714]">Book a demo</Link></nav>}</header>
}
