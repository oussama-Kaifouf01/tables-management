'use client'

import { FormEvent, useState } from 'react'
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react'

const interests = ['SheAnswers voice agent', 'POS', 'Tables & reservations', 'Customer portal', 'Sunmi order receiver', '24/7 support']

export function DemoRequestForm() {
  const [selected, setSelected] = useState<string[]>(['SheAnswers voice agent'])
  const [state, setState] = useState<'idle'|'sending'|'success'|'error'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setState('sending'); setError('')
    const form = new FormData(event.currentTarget)
    const payload = Object.fromEntries(form.entries())
    try {
      const response = await fetch('/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, interests: selected }) })
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body?.error?.message || 'Unable to send your request.') }
      setState('success')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to send your request.'); setState('error') }
  }

  if (state === 'success') return <div className="rounded-3xl border border-[#7a9e7e]/40 bg-[#7a9e7e]/10 p-8 text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-[#7a9e7e]"/><h2 className="mt-5 text-2xl font-bold">Your demo request is in.</h2><p className="mt-3 leading-7 text-[#a89e93]">Thank you. Our team will contact you shortly to arrange a time that works for you.</p></div>

  const inputClass='mt-2 h-12 w-full rounded-xl border border-white/10 bg-[#231f1b] px-4 text-sm outline-none transition placeholder:text-[#6b6259] focus:border-[#e8a838]'
  return <form onSubmit={submit} className="rounded-3xl border border-white/10 bg-[#191613] p-6 sm:p-8"><h2 className="text-2xl font-bold">Tell us about your restaurant</h2><p className="mt-2 text-sm text-[#a89e93]">Fields marked * are required.</p><div className="mt-7 grid gap-5 sm:grid-cols-2"><label className="text-sm">Your name *<input required name="name" autoComplete="name" maxLength={120} className={inputClass} placeholder="Paolo Rossi"/></label><label className="text-sm">Restaurant name *<input required name="restaurantName" autoComplete="organization" maxLength={160} className={inputClass} placeholder="La Bella Napoli"/></label><label className="text-sm">Work email *<input required type="email" name="email" autoComplete="email" maxLength={254} className={inputClass} placeholder="you@restaurant.com"/></label><label className="text-sm">Phone number<input name="phone" autoComplete="tel" maxLength={60} className={inputClass} placeholder="+39 ..."/></label><label className="text-sm">City / location *<input required name="location" autoComplete="address-level2" maxLength={180} className={inputClass} placeholder="Formia, Italy"/></label><label className="text-sm">Best time to contact you<input name="preferredContactTime" maxLength={160} className={inputClass} placeholder="Weekdays after 3 PM"/></label></div><fieldset className="mt-6"><legend className="text-sm">What are you interested in?</legend><div className="mt-3 flex flex-wrap gap-2">{interests.map(item=>{const active=selected.includes(item);return <button key={item} type="button" onClick={()=>setSelected(active?selected.filter(value=>value!==item):[...selected,item])} className={`rounded-full border px-3 py-2 text-xs transition ${active?'border-[#e8a838] bg-[#e8a838]/15 text-[#e8a838]':'border-white/10 text-[#a89e93] hover:border-white/20'}`}>{item}</button>})}</div></fieldset><label className="mt-6 block text-sm">Anything else we should know?<textarea name="message" maxLength={2000} rows={4} className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-[#231f1b] p-4 text-sm outline-none focus:border-[#e8a838]" placeholder="Tell us about your calls, tables, current tools or goals."/></label><label className="sr-only" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>{error&&<p role="alert" className="mt-4 text-sm text-[#e6846d]">{error}</p>}<button disabled={state==='sending'} className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e8a838] px-6 py-4 font-bold text-[#1a1714] disabled:opacity-60">{state==='sending'?<><Loader2 className="h-5 w-5 animate-spin"/>Sending…</>:<>Request my demo <ArrowRight className="h-5 w-5"/></>}</button><p className="mt-4 text-center text-xs leading-5 text-[#6b6259]">We use these details only to respond to your request and arrange your demo.</p></form>
}
