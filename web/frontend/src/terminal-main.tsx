import './lib/i18n'
import './lib/store/useBookingStore'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import TerminalApp from './TerminalApp'
import { initializeTheme, useThemeStore } from './lib/store/useThemeStore'

initializeTheme()

type TerminalInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const terminalWindow = window as typeof window & { __ordevoInstallPrompt?: TerminalInstallPromptEvent }
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  terminalWindow.__ordevoInstallPrompt = event as TerminalInstallPromptEvent
  window.dispatchEvent(new CustomEvent('ordevo:install-prompt-ready'))
})
window.addEventListener('appinstalled', () => {
  delete terminalWindow.__ordevoInstallPrompt
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/pos-sw.js').catch((error) => {
      console.error('POS offline shell registration failed', error)
    })
  })
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      gcTime: 5 * 60_000,
      staleTime: 0,
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
})

function TerminalToaster() {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  return <Toaster position="bottom-right" theme={resolvedTheme} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TerminalApp />
      <TerminalToaster />
    </QueryClientProvider>
  </StrictMode>,
)
