const CACHE_NAME = 'ordevo-pos-shell-v4'
const APP_SHELLS = ['/', '/index.html', '/terminal.html']
const OPTIONAL_URLS = ['/pos.webmanifest', '/pos-icon-192.png', '/pos-icon-512.png']

async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME)

  // Fetch the built HTML first, then discover Vite's content-hashed JS/CSS
  // assets. A newly installed worker does not yet control the page, so runtime
  // fetch caching alone cannot make the first reload work offline.
  const responses = await Promise.all(APP_SHELLS.map(async (url) => {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Unable to cache ${url}: ${response.status}`)
    await cache.put(url, response.clone())
    return response
  }))

  const assetUrls = new Set()
  for (const response of responses) {
    const html = await response.text()
    for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
      const parsed = new URL(match[1], self.location.origin)
      if (parsed.origin === self.location.origin && parsed.pathname.startsWith('/assets/')) {
        assetUrls.add(parsed.pathname + parsed.search)
      }
    }
  }

  await Promise.all([...assetUrls].map(async (url) => {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Unable to cache ${url}: ${response.status}`)
    await cache.put(url, response)
  }))

  // The manifest improves installation but is not required to boot the POS.
  await Promise.all(OPTIONAL_URLS.map(async (url) => {
    try {
      const response = await fetch(url, { cache: 'no-store' })
      if (response.ok) await cache.put(url, response)
    } catch { /* offline during an update; the current cache remains usable */ }
  }))
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheAppShell())
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  )
  self.clients.claim()
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_POS_SHELL' || !Array.isArray(event.data.urls)) return
  const urls = event.data.urls.filter((url) => {
    try {
      const parsed = new URL(url, self.location.origin)
      return parsed.origin === self.location.origin && !parsed.pathname.startsWith('/api/')
    } catch { return false }
  })
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(urls)))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, response.clone()))
          return response
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME)
          if (url.pathname === '/terminal.html') return cache.match('/terminal.html', { ignoreVary: true })
          return (await cache.match(url.pathname, { ignoreVary: true })) ||
            (await cache.match('/index.html', { ignoreVary: true })) ||
            cache.match('/', { ignoreVary: true })
        }),
    )
    return
  }

  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()))
      return response
    })),
  )
})
