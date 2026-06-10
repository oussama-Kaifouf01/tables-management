import { useMemo, useState } from 'react'
import { Plus, Pencil, List, ScanLine, FileJson, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { MenuPhotoImportModal } from './MenuPhotoImportModal'
import { MenuJsonImportModal } from './MenuJsonImportModal'
import { Skeleton } from '@/components/ui/Skeleton'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { MenuItemFormModal } from './MenuItemFormModal'
import {
  useMenuCategories,
  useMenuItems,
  useCreateMenuCategory,
  useDeleteMenuCategory,
  useSetItemAvailability,
  useDeleteMenuItem,
} from '@/lib/queries/usePOS'
import { useUIStore } from '@/lib/store/useUIStore'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import type { MenuItem } from '@/lib/types/pos'

function CategoryFormModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const createCategory = useCreateMenuCategory()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    await createCategory.mutateAsync({ name: name.trim(), description: description.trim() || undefined })
    setName('')
    setDescription('')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="New Category" size="sm">
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <Input
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" loading={createCategory.isPending} disabled={!name.trim()}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  )
}

const STATION_COLOR: Record<string, string> = {
  kitchen: 'bg-orange-500/10 text-orange-400',
  bar: 'bg-blue-500/10 text-blue-400',
  grill: 'bg-red-500/10 text-red-400',
  cold: 'bg-cyan-500/10 text-cyan-400',
  none: 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]',
}

export function POSMenuView() {
  const selectedCategoryId = useUIStore((s) => s.posMenuSelectedCategoryId)
  const setSelectedCategoryId = useUIStore((s) => s.setPosMenuSelectedCategoryId)
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])

  const [showCategoryModal, setShowCategoryModal] = useState(false)
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null)
  const [showItemModal, setShowItemModal] = useState(false)
  const [showPhotoImport, setShowPhotoImport] = useState(false)
  const [showJsonImport, setShowJsonImport] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const { data: catsResp, isLoading: catsLoading } = useMenuCategories()
  const categories = (catsResp as any)?.data ?? []

  const { data: itemsResp, isLoading: itemsLoading } = useMenuItems(selectedCategoryId)
  const items: MenuItem[] = (itemsResp as any)?.data ?? []

  const trimmedQuery = searchQuery.trim().toLowerCase()
  const filteredItems = useMemo(() => {
    if (!trimmedQuery) return items
    return items.filter((item) => {
      const name = item.name?.toLowerCase() ?? ''
      const description = item.description?.toLowerCase() ?? ''
      const categoryName = item.category?.name?.toLowerCase() ?? ''
      return (
        name.includes(trimmedQuery) ||
        description.includes(trimmedQuery) ||
        categoryName.includes(trimmedQuery)
      )
    })
  }, [items, trimmedQuery])

  const setAvailability = useSetItemAvailability()
  const deleteItem = useDeleteMenuItem()
  const deleteCategory = useDeleteMenuCategory()

  const openCreate = () => {
    setEditingItem(null)
    setShowItemModal(true)
  }

  const openEdit = (item: MenuItem) => {
    setEditingItem(item)
    setShowItemModal(true)
  }

  return (
    <div className="flex h-full gap-0">
      {/* Category sidebar */}
      <div className="w-56 shrink-0 border-r border-[var(--color-border-subtle)] flex flex-col">
        <div className="flex items-center justify-between px-3 py-3 border-b border-[var(--color-border-subtle)]">
          <span className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
            Categories
          </span>
          <button
            onClick={() => setShowCategoryModal(true)}
            className="h-6 w-6 flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-1">
          {catsLoading ? (
            <div className="space-y-1 px-2 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} variant="text" />
              ))}
            </div>
          ) : (
            <>
              <button
                onClick={() => setSelectedCategoryId(null)}
                className={[
                  'w-full flex items-center gap-2 px-3 py-2 text-sm rounded-[var(--radius-sm)] transition-colors text-left',
                  selectedCategoryId === null
                    ? 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]/50',
                ].join(' ')}
              >
                <List className="h-3.5 w-3.5 shrink-0" />
                All Items
                <span className="ml-auto text-xs text-[var(--color-text-muted)]">{items.length}</span>
              </button>

              {categories.map((cat: any) => (
                <button
                  key={cat.documentId}
                  onClick={() => setSelectedCategoryId(cat.documentId)}
                  className={[
                    'w-full flex items-center gap-2 px-3 py-2 text-sm rounded-[var(--radius-sm)] transition-colors text-left',
                    selectedCategoryId === cat.documentId
                      ? 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]/50',
                  ].join(' ')}
                >
                  <span className="truncate flex-1">{cat.name}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      if (confirm(`Delete category "${cat.name}"?`)) {
                        deleteCategory.mutate(cat.documentId)
                        if (selectedCategoryId === cat.documentId) setSelectedCategoryId(null)
                      }
                    }}
                    className="shrink-0 opacity-0 group-hover:opacity-100 text-[var(--color-text-muted)] hover:text-[var(--color-accent-red)] transition-colors"
                  >
                  </button>
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Items area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border-subtle)]">
          <h3 className="text-sm font-medium text-[var(--color-text-primary)]">
            {selectedCategoryId
              ? categories.find((c: any) => c.documentId === selectedCategoryId)?.name ?? 'Items'
              : 'All Items'}
          </h3>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search items..."
                className="h-8 w-56 pl-7 pr-7 text-xs rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-accent-amber)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-5 w-5 flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-base)] transition-colors"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <Button size="sm" variant="secondary" onClick={() => setShowJsonImport(true)}>
              <FileJson className="h-4 w-4 mr-1" />
              Import from JSON
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setShowPhotoImport(true)}>
              <ScanLine className="h-4 w-4 mr-1" />
              Import from photos
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Item
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {itemsLoading ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} variant="rectangular" height={120} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-sm text-[var(--color-text-muted)]">
                {selectedCategoryId
                  ? 'No items in this category. Add your first item.'
                  : 'No menu items yet. Add your first item.'}
              </p>
              <Button size="sm" variant="secondary" className="mt-3" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add Item
              </Button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-sm text-[var(--color-text-muted)]">
                No items match "{searchQuery.trim()}".
              </p>
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => setSearchQuery('')}>
                Clear search
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredItems.map((item) => (
                <div
                  key={item.documentId}
                  className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${item.isAvailable ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]'}`}>
                        {item.name}
                      </p>
                      {item.description && (
                        <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => openEdit(item)}
                      className="shrink-0 h-6 w-6 flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                      {money(item.basePrice)}
                    </span>
                    {item.category && (
                      <Badge>{item.category.name}</Badge>
                    )}
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${STATION_COLOR[item.prepStation]}`}>
                      {item.prepStation}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <div
                        onClick={() => setAvailability.mutate({ documentId: item.documentId, isAvailable: !item.isAvailable })}
                        className={[
                          'relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer',
                          item.isAvailable ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)]',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform',
                            item.isAvailable ? 'translate-x-4' : 'translate-x-0.5',
                          ].join(' ')}
                        />
                      </div>
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {item.isAvailable ? 'Available' : 'Unavailable'}
                      </span>
                    </label>
                    {item.variants.length > 0 && (
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {item.variants.length} variant{item.variants.length !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <CategoryFormModal open={showCategoryModal} onClose={() => setShowCategoryModal(false)} />
      <MenuItemFormModal
        open={showItemModal}
        onClose={() => { setShowItemModal(false); setEditingItem(null) }}
        item={editingItem}
      />
      <MenuPhotoImportModal open={showPhotoImport} onClose={() => setShowPhotoImport(false)} />
      <MenuJsonImportModal open={showJsonImport} onClose={() => setShowJsonImport(false)} />
    </div>
  )
}
