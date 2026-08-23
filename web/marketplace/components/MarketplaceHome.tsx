'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { MapPin, Search, UtensilsCrossed, Navigation, Clock3, ArrowRight } from 'lucide-react'

type Restaurant = {
  documentId: string; name: string; slug: string; phone?: string; distanceKm?: number | null
  address?: { city?: string; country?: string }; logo?: { url: string } | null; coverImage?: { url: string } | null
}

const copy = {
  en: { discover: 'Discover restaurants near you', subtitle: 'Reserve a table or order directly from independent restaurants.', search: 'Search restaurant or city', near: 'Use my location', empty: 'No restaurants found nearby', view: 'View restaurant', history: 'Order history' },
  fr: { discover: 'Découvrez les restaurants près de vous', subtitle: 'Réservez une table ou commandez directement auprès des restaurants.', search: 'Restaurant ou ville', near: 'Utiliser ma position', empty: 'Aucun restaurant trouvé', view: 'Voir le restaurant', history: 'Historique' },
  es: { discover: 'Descubre restaurantes cerca de ti', subtitle: 'Reserva una mesa o pide directamente a restaurantes independientes.', search: 'Restaurante o ciudad', near: 'Usar mi ubicación', empty: 'No se encontraron restaurantes', view: 'Ver restaurante', history: 'Historial' },
  de: { discover: 'Restaurants in deiner Nähe entdecken', subtitle: 'Reserviere einen Tisch oder bestelle direkt beim Restaurant.', search: 'Restaurant oder Stadt', near: 'Meinen Standort verwenden', empty: 'Keine Restaurants gefunden', view: 'Restaurant ansehen', history: 'Bestellverlauf' },
  it: { discover: 'Scopri i ristoranti vicino a te', subtitle: 'Prenota un tavolo o ordina direttamente dai ristoranti.', search: 'Ristorante o città', near: 'Usa la mia posizione', empty: 'Nessun ristorante trovato', view: 'Vedi ristorante', history: 'Cronologia' },
  ar: { discover: 'اكتشف المطاعم القريبة منك', subtitle: 'احجز طاولة أو اطلب مباشرة من المطاعم المستقلة.', search: 'ابحث عن مطعم أو مدينة', near: 'استخدم موقعي', empty: 'لم يتم العثور على مطاعم', view: 'عرض المطعم', history: 'سجل الطلبات' },
} as const
type Language = keyof typeof copy

export function MarketplaceHome() {
  const [language, setLanguage] = useState<Language>('en')
  const [query, setQuery] = useState('')
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [loading, setLoading] = useState(true)
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null)
  const t = copy[language]

  useEffect(() => { document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'; document.documentElement.lang = language }, [language])
  useEffect(() => {
    const params = new URLSearchParams({ q: query })
    if (location) { params.set('latitude', String(location.latitude)); params.set('longitude', String(location.longitude)); params.set('radiusKm', '50') }
    const timeout = setTimeout(async () => {
      setLoading(true)
      try { const response = await fetch(`/api/marketplace/restaurants?${params}`); const body = await response.json(); setRestaurants(body.data ?? []) }
      finally { setLoading(false) }
    }, 200)
    return () => clearTimeout(timeout)
  }, [query, location])

  const locate = () => navigator.geolocation?.getCurrentPosition((position) => setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude }))

  return <main className="min-h-screen bg-[#0f0d0b] text-[#f0ebe4]">
    <header className="border-b border-white/10 bg-[#0f0d0b]/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8a838]/15"><UtensilsCrossed className="h-5 w-5 text-[#e8a838]" /></span><span className="font-display text-xl font-semibold">Ordevo</span></Link>
        <div className="flex items-center gap-3"><Link href="/history" className="hidden text-sm text-[#a89e93] hover:text-white sm:block">{t.history}</Link><select value={language} onChange={(e) => setLanguage(e.target.value as Language)} className="rounded-lg border border-white/10 bg-[#1a1714] px-3 py-2 text-sm"><option value="en">EN</option><option value="fr">FR</option><option value="es">ES</option><option value="de">DE</option><option value="it">IT</option><option value="ar">AR</option></select></div>
      </div>
    </header>
    <section className="relative overflow-hidden border-b border-white/10 px-4 py-16 sm:px-6 sm:py-24">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(232,168,56,.16),transparent_45%)]" />
      <div className="relative mx-auto max-w-4xl text-center"><p className="mb-4 text-sm font-semibold uppercase tracking-[.22em] text-[#e8a838]">Ordevo Marketplace</p><h1 className="font-display text-4xl font-bold leading-tight sm:text-6xl">{t.discover}</h1><p className="mx-auto mt-5 max-w-2xl text-base text-[#a89e93] sm:text-lg">{t.subtitle}</p>
        <div className="mx-auto mt-9 flex max-w-2xl flex-col gap-3 rounded-2xl border border-white/10 bg-[#1a1714] p-3 shadow-2xl sm:flex-row"><label className="flex flex-1 items-center gap-3 rounded-xl bg-[#231f1b] px-4"><Search className="h-5 w-5 text-[#6b6259]"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-[#6b6259]"/></label><button onClick={locate} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#e8a838] px-5 text-sm font-semibold text-[#1a1714]"><Navigation className="h-4 w-4"/>{t.near}</button></div>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{loading ? Array.from({length:6}).map((_,i)=><div key={i} className="h-72 animate-pulse rounded-2xl bg-[#1a1714]"/>) : restaurants.map((restaurant)=><Link key={restaurant.documentId} href={`/restaurants/${restaurant.slug}`} className="group overflow-hidden rounded-2xl border border-white/10 bg-[#1a1714] transition hover:-translate-y-1 hover:border-[#e8a838]/40"><div className="h-40 bg-[#231f1b] bg-cover bg-center" style={restaurant.coverImage?.url?{backgroundImage:`url(${restaurant.coverImage.url})`}:undefined}>{!restaurant.coverImage?.url&&<div className="grid h-full place-items-center"><UtensilsCrossed className="h-10 w-10 text-[#6b6259]"/></div>}</div><div className="p-5"><div className="flex items-start gap-3">{restaurant.logo?.url&&<img src={restaurant.logo.url} alt="" className="h-11 w-11 rounded-xl object-cover"/>}<div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{restaurant.name}</h2><p className="mt-1 flex items-center gap-1 text-sm text-[#a89e93]"><MapPin className="h-4 w-4"/>{[restaurant.address?.city,restaurant.address?.country].filter(Boolean).join(', ')}</p></div>{restaurant.distanceKm!=null&&<span className="rounded-full bg-[#e8a838]/15 px-2.5 py-1 text-xs text-[#e8a838]">{restaurant.distanceKm} km</span>}</div><div className="mt-5 flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-[#7a9e7e]"><Clock3 className="h-4 w-4"/>Book or order</span><span className="flex items-center gap-1 font-semibold text-[#e8a838]">{t.view}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-1"/></span></div></div></Link>)}</div>{!loading&&restaurants.length===0&&<div className="py-20 text-center text-[#a89e93]">{t.empty}</div>}</section>
  </main>
}
