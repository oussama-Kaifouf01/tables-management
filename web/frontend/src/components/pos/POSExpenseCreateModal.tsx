import { useState } from 'react'
import { WalletCards } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useCreatePOSExpense } from '@/lib/queries/usePOS'

function numericAmount(value: string) {
  const cleaned = value.replace(',', '.').replace(/[^\d.]/g, '')
  const [whole = '', ...fractions] = cleaned.split('.')
  return fractions.length ? `${whole}.${fractions.join('').slice(0, 2)}` : whole
}

export function POSExpenseCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const createExpense = useCreatePOSExpense()
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [paidFrom, setPaidFrom] = useState<'cash' | 'card' | 'other'>('cash')
  const validAmount = /^\d+(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0

  const close = () => {
    setDescription('')
    setCategory('')
    setAmount('')
    setPaidFrom('cash')
    onClose()
  }

  const submit = () => {
    if (!description.trim() || !validAmount) return
    createExpense.mutate({
      description: description.trim(),
      category: category.trim() || null,
      amount: Number(amount),
      paidFrom,
      occurredAt: new Date().toISOString(),
    }, { onSuccess: close })
  }

  return <Modal open={open} onClose={close} title="Record expense" size="md">
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]"><WalletCards className="h-4 w-4"/>The creation time is recorded automatically.</p>
      <label className="block text-sm"><span className="mb-1 block font-medium">Description</span><input autoFocus value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What was purchased?" className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Category</span><input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Optional" className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm"><span className="mb-1 block font-medium">Amount</span><input type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(numericAmount(event.target.value))} placeholder="0.00" className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>
        <label className="block text-sm"><span className="mb-1 block font-medium">Paid from</span><select value={paidFrom} onChange={(event) => setPaidFrom(event.target.value as typeof paidFrom)} className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></label>
      </div>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button loading={createExpense.isPending} disabled={!description.trim() || !validAmount} onClick={submit}>Save expense</Button></div>
    </div>
  </Modal>
}
