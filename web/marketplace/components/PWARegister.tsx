'use client'

import { useEffect, useState } from 'react'
import { Download, Share, SquarePlus, X } from 'lucide-react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
}

function getRestaurantInstallPath() {
  const match = window.location.pathname.match(/^\/restaurants\/([^/]+)(?:\/orders\/[^/]+)?\/?$/)
  return match ? `/restaurants/${match[1]}` : null
}

function isIos() {
  const platform = window.navigator.platform || ''
  const agent = window.navigator.userAgent || ''
  return /iPad|iPhone|iPod/.test(platform) || (platform === 'MacIntel' && window.navigator.maxTouchPoints > 1) || /iPad|iPhone|iPod/.test(agent)
}

function PWAInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installPath, setInstallPath] = useState<string | null>(null)
  const [restaurantName, setRestaurantName] = useState('this restaurant')
  const [showIosHelp, setShowIosHelp] = useState(false)
  const [showManualHelp, setShowManualHelp] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const path = getRestaurantInstallPath()
    setInstallPath(path)

    if (!path || isStandalone()) return

    const title = document.title.split('|')[0]?.trim()
    setRestaurantName(title && title !== 'Restaurant' ? title : 'this restaurant')

    const dismissedKey = `ordevo:pwa-install-dismissed:${path}`
    if (window.sessionStorage.getItem(dismissedKey) === '1') {
      setDismissed(true)
      return
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setShowManualHelp(false)
      setInstallEvent(event as BeforeInstallPromptEvent)
    }

    const handleInstalled = () => {
      setInstallEvent(null)
      setShowIosHelp(false)
      setShowManualHelp(false)
      setDismissed(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)

    const iosTimer = window.setTimeout(() => {
      if (!installEvent && isIos()) {
        setShowIosHelp(true)
      }
    }, 1200)

    const manualTimer = window.setTimeout(() => {
      if (!installEvent && !isIos()) {
        setShowManualHelp(true)
      }
    }, 2500)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
      window.clearTimeout(iosTimer)
      window.clearTimeout(manualTimer)
    }
  }, [installEvent])

  const hide = () => {
    if (installPath) {
      window.sessionStorage.setItem(`ordevo:pwa-install-dismissed:${installPath}`, '1')
    }
    setDismissed(true)
  }

  const install = async () => {
    if (!installEvent) return

    await installEvent.prompt()
    const choice = await installEvent.userChoice
    setInstallEvent(null)

    if (choice.outcome === 'accepted') {
      setDismissed(true)
    }
  }

  if (!installPath || dismissed || (!installEvent && !showIosHelp && !showManualHelp)) return null

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] sm:px-4">
      <div className="mx-auto max-w-md rounded-2xl border border-black/10 bg-white p-4 text-gray-900 shadow-2xl shadow-black/25">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--color-accent-amber)] text-[#1a1714]">
            <Download className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Install {restaurantName}</p>
            <p className="mt-1 text-xs leading-5 text-gray-600">
              Open this restaurant directly from your home screen for faster ordering.
            </p>

            {showIosHelp && !installEvent ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-700">
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  <Share className="h-3.5 w-3.5" />
                  Share
                </span>
                <span className="text-gray-400">then</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  <SquarePlus className="h-3.5 w-3.5" />
                  Add to Home Screen
                </span>
              </div>
            ) : showManualHelp && !installEvent ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-700">
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  Browser menu
                </span>
                <span className="text-gray-400">then</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1">
                  Install app
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={install}
                className="mt-3 inline-flex h-10 items-center justify-center rounded-xl bg-[var(--color-accent-amber)] px-4 text-sm font-bold text-[#1a1714]"
              >
                Install app
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={hide}
            aria-label="Dismiss install prompt"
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
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.warn('PWA service worker registration failed', error)
      })
    }

    if (document.readyState === 'complete') {
      register()
      return
    }

    window.addEventListener('load', register, { once: true })
    return () => window.removeEventListener('load', register)
  }, [])

  return <PWAInstallPrompt />
}
