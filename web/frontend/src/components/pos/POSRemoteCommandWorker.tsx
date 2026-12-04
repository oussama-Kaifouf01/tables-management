import { useCallback, useEffect, useRef } from 'react'
import { getSocket } from '@/lib/socket'
import { strapiGet, strapiPost } from '@/lib/strapi'
import { printPlainText } from '@/lib/pos/receiptPrinter'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { formatPOSMoney } from '@/lib/pos/currency'

type ExpenseCommand = { id: string; type: 'print_expenses'; payload: { restaurantName: string; currency?: string; terminalName: string; businessDate: string; openedAt: string; expenses: Array<{ description: string; category?: string; amount: number; paidFrom: string; occurredAt: string }> } }

export function POSRemoteCommandWorker() {
  const running = useRef(false)
  const process = useCallback(async () => {
    if (running.current || !navigator.onLine) return
    running.current = true
    try {
      const response = await strapiGet<ExpenseCommand[]>('/api/pos/device/commands')
      for (const command of response.data ?? []) {
        if (command.type !== 'print_expenses') continue
        const total = command.payload.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0)
        const lines = [command.payload.restaurantName, command.payload.terminalName, `EXPENSES · ${command.payload.businessDate}`, '--------------------------------', ...command.payload.expenses.flatMap((expense) => [`${new Date(expense.occurredAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} ${expense.description}`, `${expense.category || 'General'} · ${expense.paidFrom}    ${formatPOSMoney(Number(expense.amount), command.payload.currency)}`]), '--------------------------------', `TOTAL    ${formatPOSMoney(total, command.payload.currency)}`, `${command.payload.expenses.length} expense(s)`, '', '']
        await printPlainText(lines.join('\n'), usePOSPrinterStore.getState().method)
        await strapiPost(`/api/pos/device/commands/${command.id}/ack`, {})
      }
    } catch (error) { console.warn('Remote POS command remains queued:', error) }
    finally { running.current = false }
  }, [])
  useEffect(() => {
    const deviceId = (() => { try { return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')?.documentId } catch { return null } })()
    const socket = getSocket()
    const onCommand = (event: { deviceDocumentId?: string }) => { if (event.deviceDocumentId === deviceId) void process() }
    socket.on('pos:deviceCommand', onCommand)
    const timer = window.setInterval(() => void process(), 10_000)
    void process()
    return () => { socket.off('pos:deviceCommand', onCommand); window.clearInterval(timer) }
  }, [process])
  return null
}
