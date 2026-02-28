export interface Customer {
  id: number
  documentId: string
  bookosId: string
  name: string
  emails: string[]
  restaurant?: { id: number; name: string }
  createdAt: string
  updatedAt: string
}
