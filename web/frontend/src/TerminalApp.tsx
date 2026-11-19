import { useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { useAuth } from './hooks/useAuth'
import LoginPage from './pages/LoginPage'
import POSPage from './pages/POSPage'
import i18next, { applyRTL } from './lib/i18n'
import { useAppStore } from './lib/store/useAppStore'
import { useThemeStore } from './lib/store/useThemeStore'

function TerminalAccess({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  const onboardingCompleted = useAppStore((state) => state.onboardingCompleted)
  const featurePOS = useAppStore((state) => state.featurePOS)

  if (isLoading) {
    return <div className="flex min-h-dvh items-center justify-center text-[var(--color-text-secondary)]">Loading terminal…</div>
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />

  if (!onboardingCompleted || !featurePOS) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg-base)] p-6">
        <section className="max-w-lg rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-[var(--color-text-primary)]">POS setup required</h1>
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]">
            Complete restaurant onboarding and enable the POS from the Ordevo portal, then reopen this terminal.
          </p>
        </section>
      </main>
    )
  }

  return children
}

export default function TerminalApp() {
  const languageCode = useAppStore((state) => state.languageCode)
  const themeMode = useThemeStore((state) => state.mode)
  const syncResolvedTheme = useThemeStore((state) => state.syncResolvedTheme)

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
      <HashRouter>
        <Routes>
          <Route path="/login" element={<LoginPage redirectTo="/" allowRegistration={false} />} />
          <Route
            path="*"
            element={
              <TerminalAccess>
                <POSPage shell="standalone" />
              </TerminalAccess>
            }
          />
        </Routes>
      </HashRouter>
    </AuthProvider>
  )
}
