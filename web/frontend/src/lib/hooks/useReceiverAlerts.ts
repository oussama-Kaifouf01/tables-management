import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReceiverPreferences } from '@/lib/store/useReceiverStore'
import { futureOrder, type ReceiverOrder } from '@/lib/pos/receiver'

export function useReceiverAlerts(orders: ReceiverOrder[], settings: ReceiverPreferences, now: number, lead: number) {
  const audio = useRef<AudioContext | null>(null)
  const [enabled, setEnabled] = useState(false)
  const silenced = useRef(new Set<string>())
  const futureSeen = useRef(new Set<string>())
  const [revision, setRevision] = useState(0)
  const waiting = orders.filter(o => o.status === 'request' && !futureOrder(o, now, lead)).map(o => o.documentId)
  const waitingKey = waiting.join(',')
  const beep = useCallback(() => {
    const ctx = audio.current
    if (!ctx || ctx.state !== 'running') return
    const oscillator = ctx.createOscillator(); const gain = ctx.createGain()
    oscillator.connect(gain); gain.connect(ctx.destination); oscillator.frequency.value = 880
    gain.gain.setValueAtTime(0.12, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5)
    oscillator.start(); oscillator.stop(ctx.currentTime + 0.5)
  }, [])
  const enable = async () => { audio.current ??= new AudioContext(); await audio.current.resume(); silenced.current.clear(); setEnabled(true); beep() }
  const silence = () => { waiting.forEach(id => silenced.current.add(id)); setRevision(v => v + 1) }
  useEffect(() => {
    if (!enabled || !settings.sound || !waiting.some(id => !silenced.current.has(id))) return
    beep(); if (settings.vibration) navigator.vibrate?.([200, 100, 200])
    const timer = window.setInterval(beep, 5000); return () => window.clearInterval(timer)
  }, [enabled, settings.sound, settings.vibration, waitingKey, beep, revision])
  const futureKey = orders.filter(o => futureOrder(o, now, lead)).map(o => o.documentId).join(',')
  useEffect(() => {
    if (!enabled || !settings.sound) return
    const ids = futureKey.split(',').filter(Boolean)
    if (ids.some(id => !futureSeen.current.has(id))) beep()
    futureSeen.current = new Set(ids)
  }, [enabled, settings.sound, futureKey, beep])
  useEffect(() => () => { void audio.current?.close() }, [])
  return { enabled, enable, silence }
}
