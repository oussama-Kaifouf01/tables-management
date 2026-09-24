import Link from 'next/link'

export const metadata = {
  title: 'Offline',
}

export default function OfflinePage() {
  return (
    <main className="min-h-screen bg-[var(--color-bg-base)] px-5 py-12 text-[var(--color-text-primary)]">
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center gap-6">
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--color-accent-amber)]">Ordevo</p>
          <h1 className="font-display text-4xl leading-tight">You are offline</h1>
          <p className="text-base leading-7 text-[var(--color-text-secondary)]">
            Your current order progress stays saved on this device. Reconnect and continue from the restaurant ordering page.
          </p>
        </div>

        <Link
          href="/restaurants"
          className="inline-flex h-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber)] px-5 text-sm font-semibold text-[#1a1714] transition hover:bg-[var(--color-accent-amber)]/90"
        >
          Back to restaurants
        </Link>
      </div>
    </main>
  )
}
