import Link from 'next/link'

export function MarketingFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#0b0908]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3">
        <div>
          <p className="font-display text-2xl font-bold">Ordevo</p>
          <p className="mt-3 max-w-sm text-sm leading-6 text-[#a89e93]">
            Restaurant operations, connected. SheAnswers remains the voice that answers every customer call.
          </p>
        </div>
        <div>
          <p className="text-sm font-semibold">Explore</p>
          <div className="mt-4 grid gap-3 text-sm text-[#a89e93]">
            <Link href="/#products">Products</Link>
            <Link href="/#pricing">Pricing</Link>
            <Link href="/about">About us</Link>
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold">Ready to answer every call?</p>
          <Link
            href="/book-demo"
            className="mt-4 inline-flex rounded-xl bg-[#e8a838] px-5 py-3 text-sm font-bold text-[#1a1714]"
          >
            Book a demo
          </Link>
        </div>
      </div>
      <div className="border-t border-white/5 px-4 py-5 text-center text-xs text-[#6b6259]">
        (c) {new Date().getFullYear()} Ordevo. SheAnswers is our AI voice agent.
      </div>
    </footer>
  )
}
