export interface Customer {
  id: number
  documentId: string
  bookosId: string
  name: string
  emails: string[]
  phones?: string[]
  deliveryAddresses?: Array<{
    address: string
    location?: string | null
    latitude?: number | string | null
    longitude?: number | string | null
    lastUsedAt?: string
    orderDocumentId?: string
  }>
  restaurant?: { id: number; name: string }
  createdAt: string
  updatedAt: string
}
