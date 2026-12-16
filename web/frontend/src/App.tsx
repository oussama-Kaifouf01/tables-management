import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import { DashboardLayout } from './components/layout/DashboardLayout'
import LoginPage from './pages/LoginPage'
import OnboardingPage from './pages/OnboardingPage'
import DashboardPage from './pages/DashboardPage'
import FloorPlanPage from './pages/FloorPlanPage'
import BookingsPage from './pages/BookingsPage'
import BookingDetailPage from './pages/BookingDetailPage'
import OpeningHoursPage from './pages/OpeningHoursPage'
import CustomersPage from './pages/CustomersPage'
import OrdersPage from './pages/OrdersPage'
import SettingsPage from './pages/SettingsPage'
import SheAnswersPage from './pages/SheAnswersPage'
import CustomerBookingPage from './pages/CustomerBookingPage'
import POSManagementPage from './pages/POSManagementPage'
import KitchenPage from './pages/KitchenPage'
import MenuManagementPage from './pages/MenuManagementPage'
import CouponsPage from './pages/CouponsPage'
import OrdevoNetworkPage from './pages/OrdevoNetworkPage'
import { DebugPanel } from './components/DebugPanel'
import i18next, { applyRTL } from './lib/i18n'
import { useAppStore } from './lib/store/useAppStore'
import { useThemeStore } from './lib/store/useThemeStore'
import { useAuth } from './hooks/useAuth'
import { Button } from './components/ui/Button'
import { LogOut, MonitorSmartphone } from 'lucide-react'

function enrolledPOSDevice(): { deviceName?: string } | null {
  try {
    return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')
  } catch {
    return null
  }
}

function PortalDeviceGuard({ children }: { children: ReactNode }) {
  useUiLanguage()

  const { logout } = useAuth()
  const device = enrolledPOSDevice()
  if (!device) return children

  const disconnect = () => {
    localStorage.removeItem('ordevo_pos_device')
    logout()
    window.location.replace('/login')
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg-base)] p-6">
      <section className="w-full max-w-lg rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center shadow-2xl">
        <MonitorSmartphone className="mx-auto h-11 w-11 text-[var(--color-accent-amber)]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-[var(--color-text-primary)]">{translateUi("Restaurant portal unavailable")}</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--color-text-secondary)]">
          {translateUi("This browser is enrolled as")}{" "}<strong>{device.deviceName || translateUi("a POS terminal")}</strong>{translateUi(". POS device credentials cannot access restaurant administration.")}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button onClick={() => window.location.assign('/terminal.html')}>{translateUi("Open POS terminal")}</Button>
          <Button variant="secondary" onClick={disconnect}><LogOut className="h-4 w-4" /> {" "}{translateUi("Disconnect POS")}</Button>
        </div>
        <p className="mt-4 text-xs text-[var(--color-text-muted)]">{translateUi("Disconnect only if you want to remove this terminal and sign in with an administrator account.")}</p>
      </section>
    </main>
  )
}

function App() {
  useUiLanguage()

  const languageCode = useAppStore((s) => s.languageCode)
  const themeMode = useThemeStore((s) => s.mode)
  const syncResolvedTheme = useThemeStore((s) => s.syncResolvedTheme)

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
      <PortalDeviceGuard>
        <BrowserRouter>
          <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute requireOnboarding={false}>
                <OnboardingPage />
              </ProtectedRoute>
            }
          />
          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/floor-plan" element={<FloorPlanPage />} />
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
            <Route path="/opening-hours" element={<OpeningHoursPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/she-answers" element={<SheAnswersPage />} />
            <Route path="/customer-page" element={<CustomerBookingPage />} />
            {/* Legacy alias — old links / bookmarks still resolve. */}
            <Route path="/booking-page" element={<CustomerBookingPage />} />
            <Route path="/pos" element={<POSManagementPage />} />
            <Route path="/menu" element={<MenuManagementPage />} />
            <Route path="/coupons" element={<CouponsPage />} />
            <Route path="/ordevo-network" element={<OrdevoNetworkPage />} />
          </Route>
          {/* Kitchen display — full screen, no sidebar */}
          <Route
            path="/kitchen"
            element={
              <ProtectedRoute>
                <KitchenPage />
              </ProtectedRoute>
            }
          />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
        <DebugPanel />
      </PortalDeviceGuard>
    </AuthProvider>
  )
}

export default App
