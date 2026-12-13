'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, Clock3, Package } from 'lucide-react'
import { translateUi, useUiLanguage } from '@/lib/uiTranslation'

type Order = { documentId: string; bookosId?: string; status: string; createdAt: string; total?: number; itemCount?: number; fulfillmentMethod?: string; slug: string }
export default function HistoryPage() {
  useUiLanguage()
  const [orders, setOrders] = useState<Order[]>([])
  useEffect(() => {
    const found: Order[] = []
    for (let index=0; index<localStorage.length; index++) { const key=localStorage.key(index); if (!key?.startsWith('public-order-status:')) continue; try { const value=JSON.parse(localStorage.getItem(key) || 'null'); if(value?.documentId) found.push({...value,slug:key.slice('public-order-status:'.length)}) } catch {} }
    setOrders(found.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)))
  }, [])
  return <main className="min-h-screen bg-[#0f0d0b] px-4 py-8 text-[#f0ebe4]"><div className="mx-auto max-w-3xl"><Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-[#a89e93] hover:text-white"><ChevronLeft className="h-4 w-4"/>{translateUi("Back to restaurants")}</Link><h1 className="font-display text-3xl font-bold">{translateUi("Your order history")}</h1><p className="mt-2 text-[#a89e93]">{translateUi("Orders saved securely on this device.")}</p><div className="mt-8 space-y-4">{orders.map((order)=><Link key={order.documentId} href={`/restaurants/${order.slug}/orders/${order.documentId}`} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#1a1714] p-5 hover:border-[#e8a838]/40"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#e8a838]/15"><Package className="h-5 w-5 text-[#e8a838]"/></span><div className="min-w-0 flex-1"><p className="font-semibold">{translateUi("Order {{value0}}", { value0: order.bookosId || order.documentId })}</p><p className="mt-1 flex items-center gap-1 text-sm text-[#a89e93]"><Clock3 className="h-3.5 w-3.5"/>{new Date(order.createdAt).toLocaleString()}</p></div><span className="rounded-full bg-white/5 px-3 py-1 text-xs capitalize">{translateUi(order.status)}</span></Link>)}{orders.length===0&&<div className="rounded-2xl border border-dashed border-white/10 py-16 text-center text-[#a89e93]">{translateUi("No saved orders yet.")}</div>}</div></div></main>
}
