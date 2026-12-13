import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Hand, MonitorSmartphone, MousePointer2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { STRAPI_BASE_URL } from '@/config/api'
import { getNativeShell, sendCredentialsToNative } from '@/lib/nativeShell'
import { usePOSPreferencesStore, type POSInputMode } from '@/lib/store/usePOSPreferencesStore'
import { storage } from '@/utils/storage'
import { useAppStore } from '@/lib/store/useAppStore'

type Enrollment = {
  sessionId: string
  secret: string
  code: string
  expiresAt: string
  qrPayload: string
}

const DEVICE_ID_KEY = 'ordevo_pos_device_id'

function deviceId() {
  const existing = localStorage.getItem(DEVICE_ID_KEY)
  if (existing) return existing
  const created = crypto.randomUUID()
  localStorage.setItem(DEVICE_ID_KEY, created)
  return created
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${STRAPI_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(json?.error?.message ?? translateUi("Device enrollment failed"))
  return json.data as T
}

export default function TerminalEnrollmentPage() {
  useUiLanguage()

  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const inputMode = usePOSPreferencesStore((state) => state.inputMode)
  const setInputMode = usePOSPreferencesStore((state) => state.setInputMode)
  const expiresIn = useMemo(() => enrollment
    ? Math.max(0, Math.ceil((new Date(enrollment.expiresAt).getTime() - Date.now()) / 1000))
    : 0, [enrollment])

  async function begin() {
    setLoading(true)
    setError('')
    try {
      const nativeShell = getNativeShell()
      const data = await post<Enrollment>('/api/pos-device-enrollment/start', {
        deviceId: nativeShell?.deviceId ?? deviceId(),
        deviceName: nativeShell
          ? `${nativeShell.platform === 'ios' ? 'iPad' : 'Android'} POS`
          : navigator.userAgent.includes('Windows') ? 'Windows POS' : 'Web POS',
        platform: nativeShell?.platform ?? 'web',
      })
      setEnrollment(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translateUi("Could not start pairing"))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void begin() }, [])

  useEffect(() => {
    if (!enrollment) return
    const timer = window.setInterval(async () => {
      try {
        const result = await post<any>('/api/pos-device-enrollment/status', {
          sessionId: enrollment.sessionId,
          secret: enrollment.secret,
        })
        if (result.status === 'expired') {
          window.clearInterval(timer)
          setError(translateUi("Pairing code expired. Generate a new code."))
          return
        }
        if (result.status !== 'approved') return
        window.clearInterval(timer)
        storage.setToken(result.jwt)
        storage.setUser(result.user)
        localStorage.setItem('ordevo_pos_device', JSON.stringify(result.device))
        if (['standalone', 'integrated', 'hybrid', 'slot_driven', 'order_receiver'].includes(result.device?.posType)) {
          useAppStore.getState().setPOSMode(result.device.posType)
        }
        sendCredentialsToNative({ jwt: result.jwt, user: result.user, device: result.device })
        window.location.reload()
      } catch (cause) {
        window.clearInterval(timer)
        setError(cause instanceof Error ? cause.message : translateUi("Pairing failed"))
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [enrollment])

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg-base)] p-6">
      <section className="w-full max-w-xl rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-8 text-center shadow-2xl">
        <MonitorSmartphone className="mx-auto h-10 w-10 text-[var(--color-accent-amber)]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-[var(--color-text-primary)]">{translateUi("Pair this POS")}</h1>
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
          {translateUi("Link this device to an existing POS from POS management or Ordevo Network using the code or QR below.")}</p>

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-[var(--color-text-primary)]">{translateUi("How will this terminal be used?")}</legend>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {([
              { mode: 'touchscreen' as POSInputMode, get label() { return translateUi("Touchscreen") }, get description() { return translateUi("Larger controls, no hover actions") }, icon: Hand },
              { mode: 'laptop' as POSInputMode, label: 'Mouse', get description() { return translateUi("Compact controls with hover") }, icon: MousePointer2 },
            ]).map(({ mode, label, description, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                aria-pressed={inputMode === mode}
                onClick={() => setInputMode(mode)}
                className={`min-h-24 rounded-[var(--radius-md)] border p-4 text-left transition-colors ${inputMode === mode
                  ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]'
                  : 'border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]'}`}
              >
                <Icon className={`h-5 w-5 ${inputMode === mode ? 'text-[var(--color-accent-amber)]' : 'text-[var(--color-text-muted)]'}`} />
                <span className="mt-2 block text-sm font-semibold text-[var(--color-text-primary)]">{label}</span>
                <span className="mt-0.5 block text-xs text-[var(--color-text-muted)]">{description}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {enrollment && !error && (
          <div className="mt-6 grid items-center gap-6 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="font-mono text-5xl font-bold tracking-[0.18em] text-[var(--color-text-primary)]">{enrollment.code}</p>
              <p className="mt-3 text-xs text-[var(--color-text-muted)]">{translateUi("One-time code · expires in about")}{" "}{Math.ceil(expiresIn / 60)} {" "}{translateUi("minutes")}</p>
            </div>
            <div className="mx-auto rounded-xl bg-white p-3">
              <QRCodeSVG value={enrollment.qrPayload} size={150} level="M" />
            </div>
          </div>
        )}

        {error && <p className="mt-6 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        <Button className="mt-6" variant="secondary" onClick={() => void begin()} loading={loading}>
          <RefreshCw className="h-4 w-4" />
          {translateUi("Generate new code")}</Button>
      </section>
    </main>
  )
}
