import { reallocateCustomerOrderProduction } from '../../../../services/productionAllocator'

async function resolveCustomerOrder(documentId: string | null | undefined) {
  if (!documentId) return null
  const strapiInstance: any = strapi
  const item = await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').findOne({
    documentId,
    populate: { customerOrder: { fields: ['documentId'] } },
  })
  return item?.customerOrder?.documentId ?? null
}

export default {
  async afterUpdate(event: any) {
    const customerOrderDocumentId = await resolveCustomerOrder(event.result?.documentId)
    if (customerOrderDocumentId) await reallocateCustomerOrderProduction(strapi, customerOrderDocumentId)
  },
  async beforeDelete(event: any) {
    const documentId = event.params?.where?.documentId ?? event.params?.where?.id
    event.state = event.state ?? {}
    event.state.customerOrderDocumentId = await resolveCustomerOrder(documentId)
  },
  async afterDelete(event: any) {
    const customerOrderDocumentId = event.state?.customerOrderDocumentId ?? null
    if (customerOrderDocumentId) await reallocateCustomerOrderProduction(strapi, customerOrderDocumentId)
  },
}
