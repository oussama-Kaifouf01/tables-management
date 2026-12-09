'use client'
import { translateUi, useUiLanguage } from '@/lib/uiTranslation'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Download, RefreshCw, Share, SquarePlus, X } from 'lucide-react'
import { trackPwaInstall } from '@/lib/pwaInstallTracking'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const INSTALL_STATE_PREFIX = 'ordevo:pwa-install-state'
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000

type InstallState = {
  installedAt?: number
  dismissedUntil?: number
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
}

function getRestaurantInstallPath(pathname: string) {
  const match = pathname.match(/^\/restaurants\/([^/]+)(?:\/orders\/[^/]+)?\/?$/)
  return match ? `/restaurants/${match[1]}` : null
}

function getRestaurantSlugFromPath(path: string | null) {
  const match = path?.match(/^\/restaurants\/([^/]+)$/)
  return match ? decodeURIComponent(match[1]) : null
}

function isIos() {
  const platform = window.navigator.platform || ''
  const agent = window.navigator.userAgent || ''
  return /iPad|iPhone|iPod/.test(platform) || (platform === 'MacIntel' && window.navigator.maxTouchPoints > 1) || /iPad|iPhone|iPod/.test(agent)
}

function getInstallStateKey(path: string) {
  return `${INSTALL_STATE_PREFIX}:${path}`
}

function readInstallState(path: string): InstallState {
  try {
    const raw = window.localStorage.getItem(getInstallStateKey(path))
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function writeInstallState(path: string, state: InstallState) {
  try {
    window.localStorage.setItem(getInstallStateKey(path), JSON.stringify(state))
  } catch {
    // Install prompting is best-effort; storage may be unavailable in private browsing.
  }
}

function isInstallPromptSuppressed(path: string) {
  const state = readInstallState(path)
  return Boolean(state.dismissedUntil && state.dismissedUntil > Date.now())
}

function markInstalled(path: string) {
  writeInstallState(path, { ...readInstallState(path), installedAt: Date.now(), dismissedUntil: undefined })
}

function markDismissed(path: string) {
  writeInstallState(path, { ...readInstallState(path), dismissedUntil: Date.now() + DISMISS_MS })
}

function PWAInstallPrompt() {
  useUiLanguage()

  const pathname = usePathname()
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installPath, setInstallPath] = useState<string | null>(null)
  const [restaurantName, setRestaurantName] = useState('this restaurant')
  const [showIosHelp, setShowIosHelp] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setInstallEvent(null)
    setShowIosHelp(false)
    setDismissed(false)

    const path = getRestaurantInstallPath(pathname)
    setInstallPath(path)

    if (!path) return

    if (isStandalone()) {
      markInstalled(path)
      const restaurantSlug = getRestaurantSlugFromPath(path)
      if (restaurantSlug) trackPwaInstall(restaurantSlug, 'standalone_launch')
      setDismissed(true)
      return
    }

    const title = document.title.split('|')[0]?.trim()
    setRestaurantName(title && title !== 'Restaurant' ? title : 'this restaurant')

    if (isInstallPromptSuppressed(path)) {
      setDismissed(true)
      return
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      if (isInstallPromptSuppressed(path)) return
      setInstallEvent(event as BeforeInstallPromptEvent)
    }

    const handleInstalled = () => {
      markInstalled(path)
      const restaurantSlug = getRestaurantSlugFromPath(path)
      if (restaurantSlug) trackPwaInstall(restaurantSlug, 'appinstalled')
      setInstallEvent(null)
      setShowIosHelp(false)
      setDismissed(true)
    }

    const handleDisplayModeChange = () => {
      if (isStandalone()) {
        markInstalled(path)
        const restaurantSlug = getRestaurantSlugFromPath(path)
        if (restaurantSlug) trackPwaInstall(restaurantSlug, 'standalone_launch')
        setInstallEvent(null)
        setShowIosHelp(false)
        setDismissed(true)
      }
    }

    const standaloneQuery = window.matchMedia('(display-mode: standalone)')
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    standaloneQuery.addEventListener('change', handleDisplayModeChange)

    const iosTimer = window.setTimeout(() => {
      if (isIos() && !isInstallPromptSuppressed(path) && !isStandalone()) {
        setShowIosHelp(true)
      }
    }, 1200)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
      standaloneQuery.removeEventListener('change', handleDisplayModeChange)
      window.clearTimeout(iosTimer)
    }
  }, [pathname])

  const hide = () => {
    if (installPath) {
      markDismissed(installPath)
    }
    setDismissed(true)
  }

  const install = async () => {
    if (!installEvent) return

    await installEvent.prompt()
    const choice = await installEvent.userChoice
    setInstallEvent(null)

    if (choice.outcome === 'accepted') {
      if (installPath) markInstalled(installPath)
      const restaurantSlug = getRestaurantSlugFromPath(installPath)
      if (restaurantSlug) trackPwaInstall(restaurantSlug, 'install_prompt_accepted')
      setDismissed(true)
    } else if (installPath) {
      markDismissed(installPath)
      setDismissed(true)
    }
  }

  if (!installPath || dismissed || (!installEvent && !showIosHelp)) return null

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] sm:px-4">
      <div className="mx-auto max-w-md rounded-2xl border border-black/10 bg-white p-4 text-gray-900 shadow-2xl shadow-black/25">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--color-accent-amber)] text-[#1a1714]">
            <Download className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{translateUi("Install")}{" "}{restaurantName}</p>
            <p className="mt-1 text-xs leading-5 text-gray-600">
              {translateUi("Open this restaurant directly from your home screen for faster ordering.")}</p>

            {showIosHelp && !installEvent ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-700">
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  <Share className="h-3.5 w-3.5" />
                  {translateUi("Share")}</span>
                <span className="text-gray-400">{translateUi("then")}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  <SquarePlus className="h-3.5 w-3.5" />
                  {translateUi("Add to Home Screen")}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={install}
                className="mt-3 inline-flex h-10 items-center justify-center rounded-xl bg-[var(--color-accent-amber)] px-4 text-sm font-bold text-[#1a1714]"
              >
                {translateUi("Install app")}</button>
            )}
          </div>
          <button
            type="button"
            onClick={hide}
            aria-label={translateUi("Dismiss install prompt")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function PWARegister() {
  useUiLanguage()

  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const [updateReady, setUpdateReady] = useState(false)
  const [dismissedUpdate, setDismissedUpdate] = useState(false)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return

    let refreshing = false

    const showUpdate = (worker?: ServiceWorker | null) => {
      setWaitingWorker(worker ?? null)
      setDismissedUpdate(false)
      setUpdateReady(true)
    }

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          if (registration.waiting) {
            showUpdate(registration.waiting)
          }

          registration.addEventListener('updatefound', () => {
            const worker = registration.installing
            if (!worker) return

            worker.addEventListener('statechange', () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                showUpdate(registration.waiting ?? worker)
              }
            })
          })

          registration.update().catch(() => {
            // Update checks are best-effort and can fail while offline.
          })
        })
        .catch((error) => {
          console.warn('PWA service worker registration failed', error)
        })
    }

    const handleControllerChange = () => {
      if (refreshing) return
      refreshing = true
      showUpdate(null)
    }

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)

    if (document.readyState === 'complete') {
      register()
      return () => navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
    }

    window.addEventListener('load', register, { once: true })
    return () => {
      window.removeEventListener('load', register)
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
    }
  }, [])

  const reloadApp = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' })
    }
    window.location.reload()
  }

  return (
    <>
      <PWAInstallPrompt />
      {updateReady && !dismissedUpdate && isStandalone() && (
        <div className="fixed inset-x-0 bottom-0 z-[90] px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] sm:px-4">
          <div className="mx-auto max-w-md rounded-2xl border border-black/10 bg-white p-4 text-gray-900 shadow-2xl shadow-black/25">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#1f2937] text-white">
                <RefreshCw className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{translateUi("App update available")}</p>
                <p className="mt-1 text-xs leading-5 text-gray-600">
                  {translateUi("Reload to use the latest menu, checkout, and app icon updates.")}</p>
                <button
                  type="button"
                  onClick={reloadApp}
                  className="mt-3 inline-flex h-10 items-center justify-center rounded-xl bg-[var(--color-accent-amber)] px-4 text-sm font-bold text-[#1a1714]"
                >
                  {translateUi("Load update")}</button>
              </div>
              <button
                type="button"
                onClick={() => setDismissedUpdate(true)}
                aria-label={translateUi("Dismiss app update")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
