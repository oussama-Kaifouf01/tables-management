import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, type ReactNode } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { useAuth } from './hooks/useAuth'
import POSPage from './pages/POSPage'
import TerminalEnrollmentPage from './pages/TerminalEnrollmentPage'
import i18next, { applyRTL } from './lib/i18n'
import { useAppStore } from './lib/store/useAppStore'
import { useThemeStore } from './lib/store/useThemeStore'
import { useSyncEngine } from './hooks/useSyncEngine'
import { POSStaffGate } from './components/pos/POSStaffGate'

function TerminalSyncEngine() {
  useUiLanguage()

  useSyncEngine()
  return null
}

function TerminalAccess({ children }: { children: ReactNode }) {
  useUiLanguage()

  const { isAuthenticated, isLoading } = useAuth()
  const onboardingCompleted = useAppStore((state) => state.onboardingCompleted)
  const featurePOS = useAppStore((state) => state.featurePOS)

  if (isLoading) {
    return <div className="flex min-h-dvh items-center justify-center text-[var(--color-text-secondary)]">{translateUi("Loading terminal…")}</div>
  }

  if (!isAuthenticated) return <TerminalEnrollmentPage />

  if (!onboardingCompleted || !featurePOS) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg-base)] p-6">
        <section className="max-w-lg rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-[var(--color-text-primary)]">{translateUi("POS setup required")}</h1>
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]">
            {translateUi("Complete restaurant onboarding and enable the POS from the Ordevo portal, then reopen this terminal.")}</p>
        </section>
      </main>
    )
  }

  return children
}

function TerminalWorkspace() {
  const posMode = useAppStore((state) => state.posMode)
  if (posMode === 'order_receiver') return <POSPage shell="standalone" />
  return <POSStaffGate><POSPage shell="standalone" /></POSStaffGate>
}

export default function TerminalApp() {
  useUiLanguage()

  const languageCode = useAppStore((state) => state.languageCode)
  const themeMode = useThemeStore((state) => state.mode)
  const syncResolvedTheme = useThemeStore((state) => state.syncResolvedTheme)

  useEffect(() => {
    const preventContextMenu = (event: MouseEvent) => event.preventDefault()
    document.documentElement.classList.add('pos-terminal-ui')
    document.addEventListener('contextmenu', preventContextMenu)
    return () => {
      document.documentElement.classList.remove('pos-terminal-ui')
      document.removeEventListener('contextmenu', preventContextMenu)
    }
  }, [])

  useEffect(() => {
    i18next.changeLanguage(languageCode)
    applyRTL(languageCode)
  }, [languageCode])

  useEffect(() => {
    syncResolvedTheme()
    if (themeMode !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => syncResolvedTheme()
    media.addEventListener?.('change', handler)
    return () => media.removeEventListener?.('change', handler)
  }, [themeMode, syncResolvedTheme])

  return (
    <AuthProvider>
      <TerminalSyncEngine />
      <HashRouter>
        <Routes>
          <Route
            path="*"
            element={
              <TerminalAccess>
                <TerminalWorkspace />
              </TerminalAccess>
            }
          />
        </Routes>
      </HashRouter>
    </AuthProvider>
  )
}
