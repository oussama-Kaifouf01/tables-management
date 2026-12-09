import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CreditCard, Delete } from 'lucide-react'
import { strapiGet, strapiPost } from '@/lib/strapi'
import { Button } from '@/components/ui/Button'

export function POSStaffGate({ children }: { children: ReactNode }) {
  useUiLanguage()

  const [required, setRequired] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const requestRef = useRef<{ resolve: (staff: any) => void; reject: (error: Error) => void } | null>(null)
  useEffect(() => { void strapiGet<any>('/api/pos/device/me').then((response) => { setRequired(response.data?.staffRequired === true); const saved = JSON.parse(localStorage.getItem('ordevo_pos_device') ?? '{}'); localStorage.setItem('ordevo_pos_device', JSON.stringify({...saved,...response.data})) }).catch(() => undefined) }, [])
  useEffect(() => {
    const handleRequest = (event: Event) => {
      const detail = (event as CustomEvent).detail
      let deviceRequiresStaff = required
      try { deviceRequiresStaff ||= JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')?.staffRequired === true } catch { /* use fetched state */ }
      if (!deviceRequiresStaff) { detail.resolve(null); return }
      requestRef.current = detail
      setCode(''); setError(''); setPromptOpen(true)
    }
    window.addEventListener('ordevo:request-order-staff', handleRequest)
    return () => window.removeEventListener('ordevo:request-order-staff', handleRequest)
  }, [required])
  const enter = async () => {
    setLoading(true); setError('')
    try { const response = await strapiPost<any>('/api/pos/staff/sign-in', { code }); requestRef.current?.resolve(response.data); requestRef.current = null; setPromptOpen(false); setCode('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : translateUi("Invalid code")) }
    finally { setLoading(false) }
  }
  const cancel = () => { const error = new Error(translateUi("Staff code entry cancelled")); error.name = 'AbortError'; requestRef.current?.reject(error); requestRef.current = null; setPromptOpen(false); setCode(''); setError('') }
  return <>
    {children}
    {required && promptOpen && <div className="fixed inset-0 z-[200] grid place-items-center bg-black/75 p-4">
      <div className="w-full max-w-sm rounded-3xl border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] p-6 text-center shadow-2xl">
        <h1 className="text-2xl font-black">{translateUi("Who is creating this order?")}</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">{translateUi("Enter the waiter or cashier code for this order")}</p>
        <div className="my-5 h-14 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-3 text-center text-2xl font-black tracking-[0.4em]">{'•'.repeat(code.length) || '—'}</div>
        <div className="grid grid-cols-3 gap-2">
          {['1','2','3','4','5','6','7','8','9'].map((number) => <button key={number} onClick={() => setCode((value) => (value + number).slice(0,12))} className="h-14 rounded-xl bg-[var(--color-bg-elevated)] text-xl font-bold active:bg-amber-400 active:text-black">{number}</button>)}
          <button onClick={() => setCode((value) => value.slice(0,-1))} className="grid h-14 place-items-center rounded-xl bg-[var(--color-bg-elevated)]"><Delete/></button>
          <button onClick={() => setCode((value) => (value + '0').slice(0,12))} className="h-14 rounded-xl bg-[var(--color-bg-elevated)] text-xl font-bold">0</button>
          <Button loading={loading} disabled={!code} onClick={() => void enter()} className="h-14">{translateUi("Enter")}</Button>
        </div>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <div className="mt-5 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)]"><CreditCard className="h-4 w-4"/> {" "}{translateUi("NFC badges are prepared but reader support is not enabled yet.")}</div>
        <Button variant="secondary" className="mt-4 w-full" disabled={loading} onClick={cancel}>{translateUi("Cancel")}</Button>
      </div>
    </div>}
  </>
}
