import { useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Choice, Toggle } from './ReceiverControls'
import { PrinterSetupCard } from '@/pages/SettingsPage'
import { useThemeStore } from '@/lib/store/useThemeStore'
import { useAppStore } from '@/lib/store/useAppStore'
import { useReceiverCommand, useReceiverTestPrint } from '@/lib/queries/useOrderReceiver'
import { translateUi as t } from '@/lib/uiTranslation'
import i18n, { applyRTL } from '@/lib/i18n'
import type { ReceiverPreferences } from '@/lib/store/useReceiverStore'
import type { Restaurant } from '@/lib/queries/useRestaurants'
import { toast } from 'sonner'

export function ReceiverSettings({ settings, setSettings, device, restaurant, onClose }: {
  settings: ReceiverPreferences; setSettings: (patch: Partial<ReceiverPreferences>) => void;
  device?: { documentId: string; deviceName: string; printerConfig?: { serialNumber?: string; bindStatus?: string; enabled?: boolean } }; restaurant?: Restaurant; onClose: () => void
}) {
  const [tab, setTab] = useState('printing')
  const [availabilityMinutes, setAvailabilityMinutes] = useState(60)
  const [serial, setSerial] = useState(device?.printerConfig?.serialNumber ?? '')
  const command = useReceiverCommand()
  const theme = useThemeStore()
  const language = useAppStore(s => s.languageCode)
  const setLanguage = useAppStore(s => s.setLanguageCode)
  const test = useReceiverTestPrint(device?.documentId)
  return <Modal open size="xl" onClose={onClose} title={t('Receiver settings')}><div className="flex flex-wrap gap-2 border-b border-[var(--color-border-subtle)] pb-4">{['printing', 'alerts', 'appearance', 'diagnostics'].map(value => <Button key={value} variant={tab === value ? 'primary' : 'secondary'} size="lg" onClick={() => setTab(value)}>{t({ printing: 'Printing', alerts: 'Alerts and queue', appearance: 'Language and appearance', diagnostics: 'Diagnostics' }[value]!)}</Button>)}</div>
    <div className="space-y-6 py-5">
      {tab === 'printing' && <>
        <Choice label={t('Printer connection')} value={settings.transport} options={[{ value: 'local', label: t('USB / network / system') }, { value: 'cloud', label: 'SUNMI NT311 Cloud' }]} onChange={transport => setSettings({ transport })} />
        {settings.transport === 'cloud' ? <section className="space-y-3"><Input label={t('Printer serial number')} value={serial} onChange={e => setSerial(e.target.value.toUpperCase())} /><p className="text-sm text-[var(--color-text-secondary)]">{device?.deviceName} · {t(device?.printerConfig?.bindStatus === 'bound' ? 'Bound' : 'Not bound')}</p><div className="flex flex-wrap gap-2"><Button size="lg" loading={command.isPending} onClick={() => command.mutate({ action: 'printer', data: { deviceId: device?.documentId, serialNumber: serial, enabled: true } }, { onSuccess: () => toast.success(t('Printer saved')) })}>{t('Save printer')}</Button><Button size="lg" variant="secondary" disabled={command.isPending || serial !== device?.printerConfig?.serialNumber || !serial} onClick={() => command.mutate({ action: 'printer', data: { deviceId: device?.documentId, action: 'bind' } }, { onSuccess: () => toast.success(t('Printer bound')) })}>{t('Bind SUNMI')}</Button><Button size="lg" variant="secondary" loading={test.isPending} disabled={!device?.printerConfig?.serialNumber} onClick={() => test.mutate()}>{t('Test print')}</Button></div></section> : <PrinterSetupCard receiver restaurant={restaurant ?? { name: '' }} />}
        <Toggle label={t('Print automatically on acceptance')} value={settings.autoPrint} onChange={autoPrint => setSettings({ autoPrint })} />
        <Toggle label={t('Kitchen ticket')} value={settings.kitchen} onChange={kitchen => setSettings({ kitchen })} />
        <Toggle label={t('Customer receipt')} value={settings.customer} onChange={customer => setSettings({ customer })} />
        <Toggle label={t('Print estimated ready time')} value={settings.readyTime} onChange={readyTime => setSettings({ readyTime })} />
        <Choice label={t('Extra customer copies')} value={settings.extraCopies} options={[0, 1, 2, 3].map(value => ({ value, label: String(value) }))} onChange={extraCopies => setSettings({ extraCopies })} />
        <Toggle label={t('Print extra copies automatically')} hint={t('When disabled, ask before printing extra copies.')} value={settings.automaticCopies} onChange={automaticCopies => setSettings({ automaticCopies })} />
        <p className="text-sm text-[var(--color-text-muted)]">{t('Kitchen tickets are queued once. Reprints require confirmation. System printing requires a tap in the print queue.')}</p>
      </>}
      {tab === 'alerts' && <><Toggle label={t('Sound for new orders')} value={settings.sound} onChange={sound => setSettings({ sound })} /><Toggle label={t('Vibration')} value={settings.vibration} onChange={vibration => setSettings({ vibration })} /><Choice label={t('Refresh interval')} value={settings.pollSeconds} options={[15, 30, 60].map(value => ({ value, label: `${value} ${t('seconds')}` }))} onChange={pollSeconds => setSettings({ pollSeconds })} /><Choice label={t('Opening queue')} value={settings.openingQueue} options={[{ value: 'now', label: t('Now') }, { value: 'scheduled', label: t('Scheduled') }, { value: 'all', label: t('All orders') }]} onChange={openingQueue => setSettings({ openingQueue })} /><p className="text-sm text-[var(--color-text-muted)]">{t('Scheduled requests move to Now at the restaurant preparation lead time. Accepted orders stay in Now.')}</p></>}
      {tab === 'appearance' && <><Choice label={t('Language')} value={language} options={[{ value: 'it', label: 'Italiano' }, { value: 'en', label: 'English' }]} onChange={value => { setSettings({ language: value }); setLanguage(value); void i18n.changeLanguage(value); applyRTL(value) }} /><Choice label={t('Theme')} value={theme.mode} options={[{ value: 'light', label: t('Light') }, { value: 'dark', label: t('Dark') }, { value: 'system', label: t('System') }]} onChange={theme.setMode} /></>}
      {tab === 'diagnostics' && <dl className="grid grid-cols-2 gap-4 text-sm"><dt>{t('Restaurant')}</dt><dd>{restaurant?.name}</dd><dt>{t('POS')}</dt><dd>{device?.deviceName}</dd><dt>{t('Printer serial number')}</dt><dd>{device?.printerConfig?.serialNumber ?? '—'}</dd><dt>{t('Connection')}</dt><dd>{t(navigator.onLine ? 'Online' : 'Offline')}</dd><dt>{t('Receipt width')}</dt><dd>{t('Configured in printer settings')}</dd><dt>{t('Settings storage')}</dt><dd>{t('This receiver terminal')}</dd></dl>}
      {tab === 'alerts' && <section className="space-y-4 border-t border-[var(--color-border-subtle)] pt-5"><h3 className="text-lg font-bold">{t('ASAP order availability')}</h3><p>{t(restaurant?.acceptAsapOrders ? 'Accepting ASAP orders' : 'ASAP orders paused')}</p><Choice label={t('Availability mode')} value={restaurant?.asapAvailabilityMode ?? 'schedule'} options={[{ value: 'schedule', label: t('Follow opening hours') }, { value: 'manual_on', label: t('Open') }, { value: 'manual_off', label: t('Paused') }]} onChange={mode => { if (!command.isPending) command.mutate({ action: 'availability', data: { deviceId: device?.documentId, mode } }) }} /><Choice label={t('Timed opening')} value={availabilityMinutes} options={[30, 60, 120, 180].map(value => ({ value, label: `${value} ${t('min')}` }))} onChange={setAvailabilityMinutes} /><Button size="lg" loading={command.isPending} onClick={() => command.mutate({ action: 'availability', data: { deviceId: device?.documentId, mode: 'manual_on', minutes: availabilityMinutes } })}>{t('Open for selected duration')}</Button>{restaurant?.asapManualUntil && <p>{t('Until')}: {new Date(restaurant.asapManualUntil).toLocaleString()}</p>}</section>}
    </div><Button size="lg" variant="secondary" onClick={onClose}>{t('Done')}</Button>
  </Modal>
}
