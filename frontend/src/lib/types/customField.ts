export type CustomFieldType = 'string' | 'number' | 'checkbox' | 'radio' | 'selector'

export interface ChoiceOption {
  id: number
  documentId: string
  bookosId: string
  name: string
}

export interface CustomField {
  id: number
  documentId: string
  bookosId: string
  name: string
  label: string
  helptext?: string
  type: CustomFieldType
  isRequired: boolean
  showAsBadge: boolean
  badgeColor?: string
  defaultOnAllOpeningHours: boolean
  activeFlows: string[]
  sortIndex: number
  choiceOptions?: ChoiceOption[]
  openingHours?: Array<{ id: number; name?: string }>
  createdAt: string
  updatedAt: string
}
