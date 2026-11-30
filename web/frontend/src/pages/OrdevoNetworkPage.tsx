import { useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Activity, Camera, Check, Clock3, Copy, Eye, KeyRound, MonitorSmartphone, QrCode, Radio, RefreshCw, ShieldOff, Smartphone, Video, Wifi, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { useReceiverDevices } from '@/lib/queries/useReceiverDevices'
import type { ReceiverDevice } from '@/lib/queries/useReceiverDevices'
import { usePOSDevices, useRevokePOSDevice } from '@/lib/queries/usePOSDevices'
import { strapiGet, strapiPost, strapiPut } from '@/lib/strapi'
import { cn } from '@/lib/utils'
import { formatRelative } from '@/lib/utils/date'
import { checkLocalRecorder, DEFAULT_LOCAL_RECORDER_CONFIG, getLocalRecorderConfig, saveLocalRecorderConfig, type LocalRecorderConfig } from '@/lib/pos/localVideoRecorder'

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

function shortId(value: string | null | undefined): string {
  if (!value) return 'No device ID'
  return value.length > 16 ? `${value.slice(0, 8)}...${value.slice(-6)}` : value
}

function inferDeviceModel(device: ReceiverDevice): string {
  const haystack = `${device.deviceName ?? ''} ${device.connection.userAgent ?? ''}`.toLowerCase()
  if (haystack.includes('t3')) return 'SUNMI T3'
  if (haystack.includes('v2')) return 'SUNMI V2s'
  if (haystack.includes('sunmi')) return 'SUNMI'
  return 'Receiver'
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return 'Never'
  return formatRelative(value)
}

function DeviceOutline({ online, model }: { online: boolean; model: string }) {
  return (
    <div
      className={cn(
        'relative grid h-40 w-28 shrink-0 place-items-center rounded-[2rem] border-2 bg-[var(--color-bg-elevated)] shadow-xl transition-all',
        online
          ? 'border-[var(--color-accent-green)] shadow-[var(--color-accent-green)]/20'
          : 'border-[var(--color-border-default)] shadow-black/10',
      )}
    >
      <div className="absolute top-3 h-1.5 w-10 rounded-full bg-[var(--color-border-strong)]" />
      <div className="absolute inset-x-3 top-7 bottom-6 rounded-[1.25rem] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-2 py-3">
        <div className={cn('mb-2 h-2 w-2 rounded-full', online ? 'bg-[var(--color-accent-green)]' : 'bg-[var(--color-text-muted)]')} />
        <div className="space-y-1.5">
          <div className="h-2 rounded-full bg-[var(--color-border-subtle)]" />
          <div className="h-2 w-10 rounded-full bg-[var(--color-border-subtle)]" />
          <div className={cn('mt-3 h-8 rounded-md', online ? 'bg-[var(--color-accent-green-dim)]' : 'bg-[var(--color-bg-overlay)]')} />
        </div>
      </div>
      <div className="absolute bottom-2 h-2 w-2 rounded-full border border-[var(--color-border-strong)]" />
      <span className="absolute -bottom-7 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
        {model}
      </span>
      {online && <span className="absolute -right-1 top-8 h-3 w-3 animate-ping rounded-full bg-[var(--color-accent-green)]" />}
    </div>
  )
}

function DeviceTile({ device }: { device: ReceiverDevice }) {
  const online = device.connection.online
  const platform = device.connection.platform ?? device.platform ?? 'unknown'
  const version = device.connection.appVersion ?? device.appVersion ?? 'unknown'

  return (
    <div
      className={cn(
        'grid gap-5 rounded-[var(--radius-md)] border bg-[var(--color-bg-surface)] p-5 transition-all sm:grid-cols-[128px_1fr]',
        online
          ? 'border-[var(--color-accent-green)]/55 shadow-lg shadow-[var(--color-accent-green)]/10'
          : 'border-[var(--color-border-subtle)]',
      )}
    >
      <div className="flex justify-center pb-7 sm:pb-0">
        <DeviceOutline online={online} model={inferDeviceModel(device)} />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-[var(--color-text-primary)]">
              {device.deviceName || 'Unnamed receiver'}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--color-text-muted)]">{shortId(device.deviceId)}</p>
          </div>
          <Badge variant={online ? 'green' : 'default'} className="gap-1.5">
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? 'Online' : 'Offline'}
          </Badge>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">Restaurant</p>
            <p className="mt-1 truncate text-sm text-[var(--color-text-secondary)]">{device.restaurant?.name ?? 'Unknown'}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">Version</p>
            <p className="mt-1 truncate text-sm text-[var(--color-text-secondary)]">{platform} app {version}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">Last seen</p>
            <p className="mt-1 truncate text-sm text-[var(--color-text-secondary)]">{timeLabel(device.lastSeenAt)}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">Connection</p>
            <p className="mt-1 truncate text-sm text-[var(--color-text-secondary)]">
              {online ? `Live since ${timeLabel(device.connection.connectedAt)}` : 'Waiting for socket'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function OrdevoNetworkPage() {
  const [qr, setQr] = useState<ReceiverLoginQr | null>(null)
  const [loading, setLoading] = useState(true)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [posCode, setPosCode] = useState('')
  const [posName, setPosName] = useState('')
  const [posType, setPosType] = useState<'standalone' | 'integrated' | 'hybrid'>('hybrid')
  const [approvingPOS, setApprovingPOS] = useState(false)
  const [imou, setImou] = useState({ appId: '', appSecret: '', dataCenter: 'eu' })
  const [imouConfigured, setImouConfigured] = useState(false)
  const [imouCameras, setImouCameras] = useState<any[]>([])
  const [selectedCamera, setSelectedCamera] = useState<any>(null)
  const [cameraPreview, setCameraPreview] = useState<{ hls?: string; coverUrl?: string } | null>(null)
  const [imouLoading, setImouLoading] = useState(false)
  const [recorder, setRecorder] = useState<LocalRecorderConfig>(() => typeof window === 'undefined' ? DEFAULT_LOCAL_RECORDER_CONFIG : getLocalRecorderConfig())
  const [recorderLoading, setRecorderLoading] = useState(false)
  const devicesQuery = useReceiverDevices()
  const posDevicesQuery = usePOSDevices()
  const revokePOSDevice = useRevokePOSDevice()
  const deviceReport = devicesQuery.data?.data
  const devices = deviceReport?.devices ?? []
  const summary = deviceReport?.summary ?? { total: 0, online: 0, offline: 0 }
  const highlightedDevice = devices.find((device) => device.connection.online) ?? devices[0] ?? null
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
    void strapiGet<any>('/api/pos/imou/config').then((response) => {
      const config = response.data
      setImou({ appId: config.appId ?? '', appSecret: '', dataCenter: config.dataCenter || 'eu' })
      setImouConfigured(config.hasSecret)
      setSelectedCamera(config.camera ?? null)
    }).catch(() => undefined)
  }, [])

  async function saveImou() {
    setImouLoading(true)
    try { await strapiPut('/api/pos/imou/config', imou); setImouConfigured(true); toast.success('Imou credentials saved'); await loadImouCameras() }
    catch (error: any) { toast.error(error.message ?? 'Could not connect to Imou') } finally { setImouLoading(false) }
  }

  async function loadImouCameras() {
    setImouLoading(true)
    try { const response = await strapiGet<any[]>('/api/pos/imou/cameras'); setImouCameras(response.data ?? []) }
    catch (error: any) { toast.error(error.message ?? 'Could not load Imou cameras') } finally { setImouLoading(false) }
  }

  async function chooseCamera(camera: any) {
    setSelectedCamera(camera); setCameraPreview(null)
    try { await strapiPut('/api/pos/imou/camera', camera); toast.success(`${camera.name} linked to POS`) } catch (error: any) { toast.error(error.message) }
  }

  async function previewCamera() {
    setImouLoading(true)
    try { const response = await strapiPost<any>('/api/pos/imou/preview', {}); setCameraPreview(response.data) }
    catch (error: any) { toast.error(error.message ?? 'Preview unavailable') } finally { setImouLoading(false) }
  }

  function saveRecorder() {
    saveLocalRecorderConfig(recorder)
    toast.success('Video replay provider saved on this POS device')
  }

  async function testRecorder() {
    saveLocalRecorderConfig(recorder)
    setRecorderLoading(true)
    try {
      const status = await checkLocalRecorder()
      if (!status.ffmpeg) throw new Error('Recorder found, but FFmpeg is not installed')
      toast.success(status.activeOrderIds.length ? `Recorder connected · ${status.activeOrderIds.length} active recording(s)` : 'Local recorder connected')
    } catch (error: any) { toast.error(error.message ?? 'Local recorder unavailable') }
    finally { setRecorderLoading(false) }
  }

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

  async function approvePOS() {
    const code = posCode.replace(/\D/g, '')
    if (code.length !== 6) return toast.error('Enter the six-digit code shown on the POS.')
    setApprovingPOS(true)
    try {
      if (!posName.trim()) return toast.error('Give this POS a name, for example “Bar POS”.')
      const response = await strapiPost<{ approved: boolean; device: { deviceName: string } }>('/api/pos-device-enrollment/approve', {
        code,
        deviceName: posName.trim(),
        posType,
      })
      toast.success(`${response.data.device.deviceName} paired successfully`)
      setPosCode('')
      setPosName('')
      await posDevicesQuery.refetch()
    } catch (error: any) {
      toast.error(error?.message ?? 'Could not pair POS terminal')
    } finally {
      setApprovingPOS(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ordevo Network"
        description="Pair, monitor, and expand the devices connected to this restaurant."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void devicesQuery.refetch()} loading={devicesQuery.isFetching}>
              <Activity className="h-4 w-4" />
              Sync
            </Button>
            <Button variant="secondary" onClick={() => void loadQr()} loading={loading}>
              <RefreshCw className="h-4 w-4" />
              New QR
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-[var(--color-accent-amber)]" />
              Receiver login QR
            </CardTitle>
            <CardDescription>Scan from the receiver app to pair a device.</CardDescription>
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
            <CardTitle>Network status</CardTitle>
            <CardDescription>{summary.online} online of {summary.total} paired devices.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5 xl:grid-cols-[180px_1fr]">
              <div className="flex justify-center pb-8 xl:pb-0">
                {highlightedDevice ? (
                  <DeviceOutline online={highlightedDevice.connection.online} model={inferDeviceModel(highlightedDevice)} />
                ) : (
                  <div className="grid h-40 w-28 place-items-center rounded-[2rem] border-2 border-dashed border-[var(--color-border-default)] text-[var(--color-text-muted)]">
                    <Smartphone className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
                  <Radio className="mb-3 h-5 w-5 text-[var(--color-accent-green)]" />
                  <p className="text-2xl font-semibold text-[var(--color-text-primary)]">{summary.online}</p>
                  <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Connected now</p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
                  <Smartphone className="mb-3 h-5 w-5 text-[var(--color-accent-amber)]" />
                  <p className="text-2xl font-semibold text-[var(--color-text-primary)]">{summary.total}</p>
                  <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Paired devices</p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
                  <Clock3 className="mb-3 h-5 w-5 text-[var(--color-accent-blue)]" />
                  <p className="text-2xl font-semibold text-[var(--color-text-primary)]">{summary.offline}</p>
                  <p className="mt-1 text-sm text-[var(--color-text-secondary)]">Offline</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Video className="h-5 w-5 text-[var(--color-accent-amber)]" /> POS video replay</CardTitle><CardDescription>Choose how this POS captures and retrieves video for order lifecycle events. The selection is device-specific.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-[220px_1fr_auto]"><select value={recorder.provider} onChange={(event) => setRecorder((value) => ({ ...value, provider: event.target.value as LocalRecorderConfig['provider'] }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="imou">Imou Cloud / SD API</option><option value="local_rtsp">Local RTSP recorder</option><option value="disabled">Disabled</option></select><p className="self-center text-sm text-[var(--color-text-muted)]">{recorder.provider === 'local_rtsp' ? 'Starts with the first order item and stops 30 seconds after submission.' : recorder.provider === 'imou' ? 'Retrieves recordings from the linked Imou camera.' : 'Lifecycle events will not offer video replay.'}</p><Button onClick={saveRecorder}>Save provider</Button></div>
          {recorder.provider === 'local_rtsp' && <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3"><div className="grid gap-2 md:grid-cols-2"><input value={recorder.agentUrl} onChange={(event) => setRecorder((value) => ({ ...value, agentUrl: event.target.value }))} placeholder="http://127.0.0.1:17871" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input type="password" value={recorder.apiKey} onChange={(event) => setRecorder((value) => ({ ...value, apiKey: event.target.value }))} placeholder="Local recorder API key" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input type="password" value={recorder.rtspUrl} onChange={(event) => setRecorder((value) => ({ ...value, rtspUrl: event.target.value }))} placeholder="rtsp://admin:password@camera:554/..." className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 md:col-span-2" /><input value={recorder.cameraName} onChange={(event) => setRecorder((value) => ({ ...value, cameraName: event.target.value }))} placeholder="Camera name" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><Button variant="secondary" onClick={() => void testRecorder()} loading={recorderLoading}><Radio className="h-4 w-4" /> Test Mac/local recorder</Button></div><p className="text-xs text-[var(--color-text-muted)]">On Mac or Windows, run <code>npm install && npm start</code> inside <code>apps/pos-recorder</code>. FFmpeg is bundled. RTSP credentials stay in this browser and are sent only to the local recorder.</p></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Check className="h-5 w-5 text-[var(--color-accent-green)]" /> Create and pair a POS</CardTitle>
          <CardDescription>Name the POS, choose how it operates, then enter the one-time code shown on its terminal.html screen. Repeat this for every separate POS.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
            <label className="space-y-1"><span className="text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">POS name</span><input value={posName} onChange={(event) => setPosName(event.target.value)} placeholder="Bar POS, Terrace POS…" className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-4" /></label>
            <label className="space-y-1"><span className="text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">POS type</span><select value={posType} onChange={(event) => setPosType(event.target.value as typeof posType)} className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-4"><option value="standalone">Standalone counter</option><option value="integrated">With tables</option><option value="hybrid">Hybrid · tables + counter</option></select></label>
          </div>
          <div className="flex max-w-md gap-2">
            <input
              value={posCode}
              onChange={(event) => setPosCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="POS pairing code"
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-4 py-2 font-mono text-xl tracking-[0.2em] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent-amber)]"
            />
            <Button onClick={() => void approvePOS()} loading={approvingPOS}>Create & link</Button>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">POS type is stored per device, so different terminals in the same restaurant can use different workflows.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Camera className="h-5 w-5 text-[var(--color-accent-amber)]" /> Imou Life camera</CardTitle><CardDescription>Connect the Open Platform app, choose the POS camera, and retrieve video around every order lifecycle timestamp.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-[1fr_1fr_140px_auto]"><input value={imou.appId} onChange={(e) => setImou((v) => ({ ...v, appId: e.target.value }))} placeholder="Imou App ID" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input type="password" value={imou.appSecret} onChange={(e) => setImou((v) => ({ ...v, appSecret: e.target.value }))} placeholder={imouConfigured ? 'App Secret saved · leave blank to keep' : 'Imou App Secret'} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input value={imou.dataCenter} onChange={(e) => setImou((v) => ({ ...v, dataCenter: e.target.value }))} placeholder="Data center, e.g. eu" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><Button onClick={() => void saveImou()} loading={imouLoading}><KeyRound className="h-4 w-4" /> Save & connect</Button></div>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold">Available cameras</p><Button variant="secondary" size="sm" onClick={() => void loadImouCameras()} disabled={!imouConfigured} loading={imouLoading}><RefreshCw className="h-4 w-4" /> Refresh list</Button></div>
          {imouCameras.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{imouCameras.map((camera) => <button key={`${camera.deviceId}-${camera.channelId}`} onClick={() => void chooseCamera(camera)} className={cn('rounded-[var(--radius-md)] border p-3 text-left', selectedCamera?.deviceId === camera.deviceId && selectedCamera?.channelId === camera.channelId ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]' : 'border-[var(--color-border-subtle)]')}><div className="flex items-center gap-2"><Camera className="h-4 w-4" /><strong className="min-w-0 flex-1 truncate">{camera.name}</strong><span className={cn('h-2 w-2 rounded-full', camera.online ? 'bg-green-400' : 'bg-zinc-500')} /></div><p className="mt-1 font-mono text-xs text-[var(--color-text-muted)]">{camera.deviceId} · channel {camera.channelId}</p></button>)}</div>}
          {selectedCamera && <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3"><div className="flex items-center justify-between gap-2"><div><p className="font-semibold">Linked: {selectedCamera.name}</p><p className="text-xs text-[var(--color-text-muted)]">Used for POS lifecycle replay windows.</p></div><Button variant="secondary" onClick={() => void previewCamera()} loading={imouLoading}><Eye className="h-4 w-4" /> Preview</Button></div>{cameraPreview?.coverUrl && <img src={cameraPreview.coverUrl} alt={`${selectedCamera.name} preview`} className="mt-3 max-h-72 w-full rounded object-contain bg-black" />}{cameraPreview?.hls && <a href={cameraPreview.hls} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-[var(--color-accent-amber)]">Open live HLS stream</a>}</div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MonitorSmartphone className="h-5 w-5 text-[var(--color-accent-amber)]" /> POS terminals</CardTitle>
          <CardDescription>Device-scoped terminals can use the POS only. Revoking a terminal invalidates its token immediately.</CardDescription>
        </CardHeader>
        <CardContent>
          {posDevicesQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-[var(--color-text-muted)]">Loading POS terminals...</p>
          ) : (posDevicesQuery.data?.data ?? []).length === 0 ? (
            <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-8 text-center text-sm text-[var(--color-text-muted)]">No POS terminal has been paired yet.</p>
          ) : (
            <div className="grid gap-3">
              {(posDevicesQuery.data?.data ?? []).map((device) => (
                <div key={device.documentId} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-[var(--color-text-primary)]">{device.deviceName}</p>
                      <Badge variant={device.status === 'active' ? 'green' : 'default'}>{device.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">{device.posType === 'integrated' ? 'With tables' : device.posType === 'standalone' ? 'Standalone' : 'Hybrid'} · {device.platform} · {device.station ?? 'No station'}{device.sequencePrefix ? ` · sequence ${device.sequencePrefix}1, ${device.sequencePrefix}2…` : ''} · last seen {timeLabel(device.lastSeenAt)}</p>
                  </div>
                  {device.status === 'active' && (
                    <Button
                      variant="secondary"
                      loading={revokePOSDevice.isPending && revokePOSDevice.variables === device.documentId}
                      onClick={() => revokePOSDevice.mutate(device.documentId, {
                        onSuccess: () => toast.success(`${device.deviceName} revoked`),
                        onError: (error) => toast.error(error.message),
                      })}
                    >
                      <ShieldOff className="h-4 w-4" />
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Connected devices</CardTitle>
          <CardDescription>Receiver devices registered to this restaurant account.</CardDescription>
        </CardHeader>
        <CardContent>
          {devicesQuery.isLoading ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-12 text-center text-sm text-[var(--color-text-muted)]">
              Loading devices...
            </div>
          ) : devicesQuery.isError ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--color-accent-red)]/35 bg-[var(--color-accent-red-dim)] px-4 py-3 text-sm text-[var(--color-accent-red)]">
              Could not load connected devices.
            </div>
          ) : devices.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-12 text-center text-sm text-[var(--color-text-muted)]">
              No receiver devices have paired yet.
            </div>
          ) : (
            <div className="grid gap-4">
              {devices.map((device) => (
                <DeviceTile key={device.documentId} device={device} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
