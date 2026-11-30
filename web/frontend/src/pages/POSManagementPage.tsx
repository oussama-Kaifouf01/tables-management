import { useState } from 'react'
import { Activity, BarChart3, History, Link2, MonitorSmartphone, Power, PowerOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { POSReportsView } from '@/components/pos/POSReportsView'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { usePOSDevices, useSetPOSDeviceStatus } from '@/lib/queries/usePOSDevices'
import { formatRelative } from '@/lib/utils/date'

type PortalTab = 'systems' | 'reports'

const typeLabel = (type: string) => type === 'standalone' ? 'Standalone counter' : type === 'integrated' ? 'With tables' : 'Hybrid'

export default function POSManagementPage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<PortalTab>('systems')
  const devicesQuery = usePOSDevices()
  const setStatus = useSetPOSDeviceStatus()
  const devices = devicesQuery.data?.data ?? []

  const changeStatus = (documentId: string, deviceName: string, status: 'active' | 'disabled') => {
    setStatus.mutate({ documentId, status }, {
      onSuccess: () => toast.success(`${deviceName} ${status === 'active' ? 'enabled' : 'disabled'}`),
      onError: (error) => toast.error(error.message),
    })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="POS management"
        description="Create and control POS systems, then review each terminal's history, analytics, drawers, and expenses. Sales are handled only in terminal.html."
        actions={<Button onClick={() => navigate('/ordevo-network#link-pos')}><Link2 className="h-4 w-4" /> Create & link POS</Button>}
      />

      <div className="flex gap-1 border-b border-[var(--color-border-subtle)] pb-3">
        <Button variant={tab === 'systems' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('systems')}><MonitorSmartphone className="h-4 w-4" /> POS systems</Button>
        <Button variant={tab === 'reports' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('reports')}><BarChart3 className="h-4 w-4" /> History, analytics & expenses</Button>
      </div>

      {tab === 'systems' ? (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div><CardTitle>Restaurant POS systems</CardTitle><CardDescription>Each POS is tracked separately. Disabling one immediately blocks its cloud access without deleting its history.</CardDescription></div>
              <Button variant="secondary" size="sm" onClick={() => void devicesQuery.refetch()} loading={devicesQuery.isFetching}><Activity className="h-4 w-4" /> Refresh</Button>
            </div>
          </CardHeader>
          <CardContent>
            {devicesQuery.isLoading ? <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">Loading POS systems…</p> : devices.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-12 text-center"><MonitorSmartphone className="mx-auto h-9 w-9 text-[var(--color-text-muted)]" /><p className="mt-3 font-semibold">No POS systems yet</p><Button className="mt-4" onClick={() => navigate('/ordevo-network#link-pos')}>Create your first POS</Button></div>
            ) : <div className="grid gap-3">{devices.map((device) => (
              <div key={device.documentId} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-[var(--color-text-primary)]">{device.deviceName}</p><Badge variant={device.status === 'active' ? 'green' : 'default'}>{device.status}</Badge>{device.sequencePrefix && <Badge>{device.sequencePrefix} sequence</Badge>}</div><p className="mt-1 text-xs text-[var(--color-text-muted)]">{typeLabel(device.posType)} · {device.platform} · {device.station || 'No station'} · last seen {device.lastSeenAt ? formatRelative(device.lastSeenAt) : 'never'}</p></div>
                <div className="flex gap-2"><Button variant="secondary" size="sm" onClick={() => { setTab('reports'); }}><History className="h-4 w-4" /> View activity</Button>{device.status !== 'revoked' && <Button variant="secondary" size="sm" loading={setStatus.isPending && setStatus.variables?.documentId === device.documentId} onClick={() => changeStatus(device.documentId, device.deviceName, device.status === 'active' ? 'disabled' : 'active')}>{device.status === 'active' ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}{device.status === 'active' ? 'Disable' : 'Enable'}</Button>}</div>
              </div>
            ))}</div>}
          </CardContent>
        </Card>
      ) : <div className="min-h-[65dvh]"><POSReportsView /></div>}
    </div>
  )
}
