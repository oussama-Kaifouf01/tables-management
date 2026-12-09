import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useMemo, useState } from 'react'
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
  useUiLanguage()

  const createExpense = useCreatePOSExpense()
  const categories = useMemo(() => {
    try {
      const configured = JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')?.expenseCategories
      return Array.isArray(configured) ? configured.map(String).filter(Boolean) : ['Supplies', 'Ingredients', 'Maintenance', 'Transport', 'Utilities']
    } catch { return ['Supplies', 'Ingredients', 'Maintenance', 'Transport', 'Utilities'] }
  }, [open])
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [otherCategory, setOtherCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [paidFrom, setPaidFrom] = useState<'cash' | 'card' | 'other'>('cash')
  const validAmount = /^\d+(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0

  const close = () => {
    setDescription('')
    setCategory('')
    setOtherCategory('')
    setAmount('')
    setPaidFrom('cash')
    onClose()
  }

  const submit = () => {
    const savedCategory = category === '__other__' ? otherCategory.trim() : category
    if (!description.trim() || !savedCategory || !validAmount) return
    createExpense.mutate({
      description: description.trim(),
      category: savedCategory,
      amount: Number(amount),
      paidFrom,
      occurredAt: new Date().toISOString(),
    }, { onSuccess: close })
  }

  return <Modal open={open} onClose={close} title={translateUi("Record expense")} size="md">
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]"><WalletCards className="h-4 w-4"/>{translateUi("The creation time is recorded automatically.")}</p>
      <label className="block text-sm"><span className="mb-1 block font-medium">{translateUi("Description")}</span><input autoFocus value={description} onChange={(event) => setDescription(event.target.value)} placeholder={translateUi("What was purchased?")} className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">{translateUi("Category")}</span><select value={category} onChange={(event) => setCategory(event.target.value)} className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="">{translateUi("Select category")}</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}<option value="__other__">{translateUi("Other")}</option></select></label>
      {category === '__other__' && <label className="block text-sm"><span className="mb-1 block font-medium">{translateUi("Other category")}</span><input value={otherCategory} maxLength={60} onChange={(event) => setOtherCategory(event.target.value)} placeholder={translateUi("Enter category")} className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>}
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm"><span className="mb-1 block font-medium">{translateUi("Amount")}</span><input type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(numericAmount(event.target.value))} placeholder="0.00" className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"/></label>
        <label className="block text-sm"><span className="mb-1 block font-medium">{translateUi("Paid from")}</span><select value={paidFrom} onChange={(event) => setPaidFrom(event.target.value as typeof paidFrom)} className="w-full rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="cash">{translateUi("Cash")}</option><option value="card">{translateUi("Card")}</option><option value="other">{translateUi("Other")}</option></select></label>
      </div>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>{translateUi("Cancel")}</Button><Button loading={createExpense.isPending} disabled={!description.trim() || !validAmount || !category || (category === '__other__' && !otherCategory.trim())} onClick={submit}>{translateUi("Save expense")}</Button></div>
    </div>
  </Modal>
}
