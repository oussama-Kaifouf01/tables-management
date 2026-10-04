const INSTALL_ID_PREFIX = 'ordevo:pwa-install-id'

function key(slug: string) {
  return `${INSTALL_ID_PREFIX}:${slug}`
}

export function getPwaInstallId(slug: string) {
  if (typeof window === 'undefined') return null
  const normalized = slug.trim()
  if (!normalized) return null

  try {
    const existing = window.localStorage.getItem(key(normalized))
    if (existing) return existing
    const id = `pwa_${normalized}_${Date.now()}_${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`
    window.localStorage.setItem(key(normalized), id)
    return id
  } catch {
    return null
  }
}

function platform() {
  if (typeof window === 'undefined') return 'unknown'
  const userAgent = window.navigator.userAgent || ''
  if (/iPad|iPhone|iPod/.test(userAgent)) return 'ios'
  if (/Android/.test(userAgent)) return 'android'
  if (/Windows/.test(userAgent)) return 'windows'
  if (/Mac OS X/.test(userAgent)) return 'macos'
  return 'web'
}

function displayMode() {
  if (typeof window === 'undefined') return 'browser'
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    ? 'standalone'
    : 'browser'
}

export function trackPwaInstall(
  restaurantSlug: string,
  source: string,
  customer?: { name?: string; phone?: string; email?: string },
) {
  const installId = getPwaInstallId(restaurantSlug)
  if (!installId) return

  fetch('/api/public/pwa-installs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      restaurantSlug,
      installId,
      source,
      platform: platform(),
      displayMode: displayMode(),
      customerName: customer?.name,
      customerPhone: customer?.phone,
      customerEmail: customer?.email,
    }),
    keepalive: true,
  }).catch(() => {
    // Tracking must never block ordering or install UX.
  })
}
