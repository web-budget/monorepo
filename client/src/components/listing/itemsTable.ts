export interface ItemsTableColumn {
  field: string
  header: string
  sortable?: boolean
  class?: string
  align?: 'end'
  mono?: boolean
  wide?: boolean
  mobile?: 'title' | 'value' | 'line' | 'hide'
  mobileLabel?: boolean
  mobileClass?: string
  srOnly?: boolean
  truncate?: boolean
  pinned?: boolean
}

export interface ItemsTableItem {
  id: string
  active?: boolean
}

export interface ItemsTableSortEvent {
  sortField: string
  sortOrder: 'asc' | 'desc'
}

export interface ItemsTablePageEvent {
  currentPage: number
  pageSize: number
}

export interface ItemsTableRowEvent<T extends ItemsTableItem = ItemsTableItem> {
  data: T
  index: number
}

export const MINIMUM_PAGE_SIZE = 25

export const PAGE_SIZE_OPTIONS = [MINIMUM_PAGE_SIZE, 50, 100]
