import { useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Copy, RefreshCw, Smartphone, Wifi } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { strapiPost } from '@/lib/strapi'

type ReceiverLoginQr = {
  code: string
  qrPayload: string
  expiresAt: string
  ttlSeconds: number
}

function secondsUntil(iso: string | null): number {
  if (!iso) return 0
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000))
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export default function OrdevoNetworkPage() {
  const [qr, setQr] = useState<ReceiverLoginQr | null>(null)
  const [loading, setLoading] = useState(true)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const expired = secondsLeft <= 0
  const statusLabel = useMemo(() => {
    if (loading) return 'Preparing pairing code'
    if (!qr) return 'Pairing unavailable'
    if (expired) return 'QR expired'
    return `Expires in ${formatTimer(secondsLeft)}`
  }, [expired, loading, qr, secondsLeft])

  async function loadQr() {
    setLoading(true)
    try {
      const res = await strapiPost<ReceiverLoginQr>('/api/receiver-login/qr', {})
      setQr(res.data)
      setSecondsLeft(secondsUntil(res.data.expiresAt))
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to create receiver login QR')
      setQr(null)
      setSecondsLeft(0)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadQr()
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft(secondsUntil(qr?.expiresAt ?? null))
    }, 1000)
    return () => window.clearInterval(id)
  }, [qr?.expiresAt])

  useEffect(() => {
    if (!qr || secondsLeft !== 15) return
    toast.message('Receiver login QR expires soon')
  }, [qr, secondsLeft])

  async function copyPayload() {
    if (!qr?.qrPayload) return
    await navigator.clipboard.writeText(qr.qrPayload)
    toast.success('Pairing payload copied')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ordevo Network"
        description="Pair Sunmi receiver devices with this restaurant account."
        actions={
          <Button variant="secondary" onClick={() => void loadQr()} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            New QR
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Receiver login QR</CardTitle>
            <CardDescription>Open the receiver app, tap QR login, and scan this code.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center gap-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-white p-4">
                {qr?.qrPayload && !expired ? (
                  <QRCodeSVG value={qr.qrPayload} size={256} level="M" includeMargin />
                ) : (
                  <div className="flex h-64 w-64 items-center justify-center text-center text-sm font-medium text-slate-500">
                    {loading ? 'Creating QR...' : 'Refresh to create a new QR'}
                  </div>
                )}
              </div>

              <div className="flex w-full items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2">
                <span className="text-sm text-[var(--color-text-secondary)]">{statusLabel}</span>
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-accent-amber)]" />
              </div>

              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="secondary" onClick={copyPayload} disabled={!qr?.qrPayload}>
                  <Copy className="h-4 w-4" />
                  Copy
                </Button>
                <Button onClick={() => void loadQr()} loading={loading}>
                  <RefreshCw className="h-4 w-4" />
                  Refresh
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Connected workflow</CardTitle>
            <CardDescription>The QR creates a short-lived receiver session for this account.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
                <Smartphone className="mb-3 h-5 w-5 text-[var(--color-accent-amber)]" />
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">Fast device login</p>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">No password typing on the Sunmi terminal.</p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-4">
                <Wifi className="mb-3 h-5 w-5 text-[var(--color-accent-amber)]" />
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">One-time pairing</p>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Codes expire quickly and cannot be reused after scanning.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
