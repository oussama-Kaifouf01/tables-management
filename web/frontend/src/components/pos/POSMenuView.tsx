import { useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, List, ScanLine, FileJson, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { MenuPhotoImportModal } from './MenuPhotoImportModal'
import { MenuJsonImportModal } from './MenuJsonImportModal'
import { Skeleton } from '@/components/ui/Skeleton'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { MenuItemFormModal } from './MenuItemFormModal'
import { MenuImageField } from './MenuImageField'
import { POSVisualKeyboardField } from './POSVisualInput'
import {
  useMenuCategories,
  useMenuItems,
  useCreateMenuCategory,
  useUpdateMenuCategory,
  useDeleteMenuCategory,
  useSetItemAvailability,
  useDeleteMenuItem,
} from '@/lib/queries/usePOS'
import { useUIStore } from '@/lib/store/useUIStore'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import { resolvePOSImageUrl } from '@/lib/pos/images'
import type { MenuCategory, MenuItem } from '@/lib/types/pos'

function CategoryFormModal({
  open,
  onClose,
  category,
}: {
  open: boolean
  onClose: () => void
  category?: MenuCategory | null
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const createCategory = useCreateMenuCategory()
  const updateCategory = useUpdateMenuCategory()
  const isEdit = !!category

  useEffect(() => {
    if (!open) return
    setName(category?.name ?? '')
    setDescription(category?.description ?? '')
    setImageUrl(category?.imageUrl ?? '')
  }, [open, category])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (isEdit) {
      await updateCategory.mutateAsync({
        documentId: category!.documentId,
        name: name.trim(),
        description: description.trim() || '',
        imageUrl: imageUrl.trim() || null,
      })
    } else {
      await createCategory.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        imageUrl: imageUrl.trim() || null,
      })
    }
    setName('')
    setDescription('')
    setImageUrl('')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Category' : 'New Category'} size="sm">
      <form onSubmit={handleSubmit} className="space-y-3">
        <POSVisualKeyboardField
          label="Name"
          value={name}
          onChange={setName}
        />
        <POSVisualKeyboardField
          label="Description"
          value={description}
          onChange={setDescription}
          multiline
        />
        <MenuImageField
          label="Category image"
          value={imageUrl}
          onChange={setImageUrl}
          imageClassName="h-32"
        />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            size="sm"
            loading={createCategory.isPending || updateCategory.isPending}
            disabled={!name.trim()}
          >
            {isEdit ? 'Save' : 'Create'}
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
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null)
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null)
  const [showItemModal, setShowItemModal] = useState(false)
  const [showPhotoImport, setShowPhotoImport] = useState(false)
  const [showJsonImport, setShowJsonImport] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const { data: catsResp, isLoading: catsLoading } = useMenuCategories()
  const categories = (catsResp as any)?.data ?? []

  const { data: itemsResp, isLoading: itemsLoading } = useMenuItems(selectedCategoryId)
  const items: MenuItem[] = (itemsResp as any)?.data ?? []
  const { data: allItemsResp } = useMenuItems()
  const allItems: MenuItem[] = (allItemsResp as any)?.data ?? []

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
            onClick={() => {
              setEditingCategory(null)
              setShowCategoryModal(true)
            }}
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
                type="button"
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
                <span className="ml-auto text-xs text-[var(--color-text-muted)]">{allItems.length}</span>
              </button>

              {categories.map((cat: MenuCategory) => {
                const categoryImage = resolvePOSImageUrl(cat.imageUrl)
                return (
                <div
                  key={cat.documentId}
                  className={[
                    'group flex w-full items-center gap-2 rounded-[var(--radius-sm)] text-sm transition-colors',
                    selectedCategoryId === cat.documentId
                      ? 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]/50',
                  ].join(' ')}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.documentId)}
                    className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left"
                  >
                    {categoryImage && (
                      <img
                        src={categoryImage}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded-[var(--radius-sm)] object-cover"
                      />
                    )}
                    <span className="block truncate">{cat.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit category ${cat.name}`}
                    title="Edit category"
                    onClick={(e) => {
                      e.stopPropagation()
                      setEditingCategory(cat)
                      setShowCategoryModal(true)
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete category ${cat.name}`}
                    title="Delete category"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (confirm(`Delete category "${cat.name}"? Items in it will move to No category.`)) {
                        deleteCategory.mutate(cat.documentId)
                        if (selectedCategoryId === cat.documentId) setSelectedCategoryId(null)
                      }
                    }}
                    className="mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] transition-colors hover:bg-red-500/10 hover:text-[var(--color-accent-red)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                )
              })}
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
            <div>
              <POSVisualKeyboardField
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search items..."
                className="w-56"
                inputClassName="h-8 text-xs rounded-[var(--radius-md)]"
              />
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
                    {resolvePOSImageUrl(item.imageUrl) && (
                      <img
                        src={resolvePOSImageUrl(item.imageUrl)!}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-[var(--radius-sm)] object-cover"
                      />
                    )}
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
                      type="button"
                      onClick={() => openEdit(item)}
                      aria-label={`Edit ${item.name}`}
                      title="Edit item"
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
                    {item.orderRole === 'child_only' && (
                      <Badge variant="amber">Extra only</Badge>
                    )}
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${STATION_COLOR[item.prepStation]}`}>
                      {item.prepStation}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <div
                        role="switch"
                        aria-checked={item.isAvailable}
                        aria-label={`${item.name} availability`}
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
                    <button
                      type="button"
                      aria-label={`Delete ${item.name}`}
                      title="Delete item"
                      onClick={() => {
                        if (confirm(`Delete item "${item.name}"?`)) deleteItem.mutate(item.documentId)
                      }}
                      className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] transition-colors hover:bg-red-500/10 hover:text-[var(--color-accent-red)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <CategoryFormModal
        open={showCategoryModal}
        onClose={() => {
          setShowCategoryModal(false)
          setEditingCategory(null)
        }}
        category={editingCategory}
      />
      <MenuItemFormModal
        open={showItemModal}
        onClose={() => { setShowItemModal(false); setEditingItem(null) }}
        item={editingItem}
        defaultCategoryDocumentId={selectedCategoryId}
      />
      <MenuPhotoImportModal open={showPhotoImport} onClose={() => setShowPhotoImport(false)} />
      <MenuJsonImportModal open={showJsonImport} onClose={() => setShowJsonImport(false)} />
    </div>
  )
}
