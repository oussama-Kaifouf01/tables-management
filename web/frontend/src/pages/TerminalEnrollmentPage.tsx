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
    <main className="pos-pairing-screen flex h-dvh min-h-0 items-center justify-center overflow-hidden bg-[var(--color-bg-base)] p-2 sm:p-3">
      <section className="max-h-full w-full max-w-3xl overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 text-center shadow-2xl sm:p-5">
        <MonitorSmartphone className="mx-auto h-8 w-8 text-[var(--color-accent-amber)] sm:h-9 sm:w-9" />
        <h1 className="mt-1 font-display text-lg font-bold text-[var(--color-text-primary)] sm:text-2xl">{translateUi("Pair this POS")}</h1>
        <p className="mx-auto mt-1 max-w-2xl text-xs text-[var(--color-text-secondary)] sm:text-sm">
          {translateUi("Link this device to an existing POS from POS management or Ordevo Network using the code or QR below.")}</p>

        <fieldset className="mt-2">
          <legend className="text-xs font-semibold text-[var(--color-text-primary)] sm:text-sm">{translateUi("How will this terminal be used?")}</legend>
          <div className="mx-auto mt-1 grid max-w-xl grid-cols-2 gap-2">
            {([
              { mode: 'touchscreen' as POSInputMode, get label() { return translateUi("Touchscreen") }, get description() { return translateUi("Larger controls, no hover actions") }, icon: Hand },
              { mode: 'laptop' as POSInputMode, label: 'Mouse', get description() { return translateUi("Compact controls with hover") }, icon: MousePointer2 },
            ]).map(({ mode, label, description, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                aria-pressed={inputMode === mode}
                onClick={() => setInputMode(mode)}
                className={`min-h-12 rounded-[var(--radius-md)] border p-2 text-left transition-colors sm:min-h-20 sm:p-3 ${inputMode === mode
                  ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]'
                  : 'border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]'}`}
              >
                <Icon className={`h-5 w-5 ${inputMode === mode ? 'text-[var(--color-accent-amber)]' : 'text-[var(--color-text-muted)]'}`} />
                <span className="mt-1 block text-xs font-semibold text-[var(--color-text-primary)] sm:text-sm">{label}</span>
                <span className="mt-0.5 block text-[10px] leading-tight text-[var(--color-text-muted)] sm:text-xs">{description}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {enrollment && !error && (
          <div className="mx-auto mt-2 grid max-w-xl items-center gap-2 sm:grid-cols-[1fr_auto] sm:gap-5">
            <div>
              <p className="font-mono text-4xl font-bold tracking-[0.16em] text-[var(--color-text-primary)] sm:text-5xl">{enrollment.code}</p>
              <p className="mt-1 text-[10px] text-[var(--color-text-muted)] sm:text-xs">{translateUi("One-time code · expires in about")} {" "}{Math.ceil(expiresIn / 60)} {" "}{translateUi("minutes")}</p>
            </div>
            <div className="mx-auto rounded-lg bg-white p-2">
              <QRCodeSVG value={enrollment.qrPayload} size={96} level="M" />
            </div>
          </div>
        )}

        {error && <p className="mt-3 rounded-lg bg-red-500/10 p-2 text-xs text-red-400">{error}</p>}
        <Button className="mt-2" variant="secondary" onClick={() => void begin()} loading={loading}>
          <RefreshCw className="h-4 w-4" />
          {translateUi("Generate new code")}</Button>
      </section>
    </main>
  )
}
