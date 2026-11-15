import { factories } from '@strapi/strapi'

function relationDocumentId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value && typeof value === 'object') {
    const documentId = (value as { documentId?: unknown }).documentId
    if (typeof documentId === 'string' && documentId.trim()) return documentId.trim()
  }
  return null
}

export default factories.createCoreController('api::booking-pre-order-item.booking-pre-order-item', ({ strapi }) => ({
  async create(ctx) {
    const body = ctx.request.body as any
    const data = body?.data ?? {}
    const menuItemDocumentId = relationDocumentId(data.menuItem)

    if (menuItemDocumentId) {
      const menuItem = await (strapi as any).documents('api::menu-item.menu-item').findOne({
        documentId: menuItemDocumentId,
        fields: ['documentId', 'name', 'soldByWeight', 'minimumWeightGrams'],
      }) as any

      if (!menuItem) return ctx.badRequest('Menu item not found')
      if (menuItem.soldByWeight === true) {
        const weightGrams = Number(data.weightGrams)
        const minimumWeightGrams = Math.max(1, Number(menuItem.minimumWeightGrams) || 1)
        if (!Number.isInteger(weightGrams) || weightGrams < minimumWeightGrams || weightGrams > 10000000) {
          return ctx.badRequest(`Enter a valid weight of at least ${minimumWeightGrams} grams for ${menuItem.name}`)
        }
        data.weightGrams = weightGrams
        data.quantity = 1
        data.weightIsEstimate = true
      } else if (data.weightGrams != null) {
        return ctx.badRequest(`${menuItem.name} is sold by item, so weight must not be provided`)
      }
    }

    ctx.request.body = { ...body, data }
    return super.create(ctx)
  },
}))
