import { apiClient } from './client'
import type { ListCounts, InvoiceQuery, InvoiceView, PagedResponse } from '@/types'

const PATH = '/financial/invoices'

function toParams(query: InvoiceQuery) {
  return { ...query, statuses: query.statuses?.join(',') }
}

export const invoicesApi = {
  findAll(query: InvoiceQuery): Promise<PagedResponse<InvoiceView>> {
    return apiClient
      .get<PagedResponse<InvoiceView>>(PATH, { params: toParams(query) })
      .then((response) => response.data)
  },

  counts(query: InvoiceQuery): Promise<ListCounts<'open' | 'closed' | 'paid'>> {
    return apiClient
      .get<ListCounts<'open' | 'closed' | 'paid'>>(`${PATH}/counts`, { params: toParams(query) })
      .then((response) => response.data)
  },

  findById(id: string): Promise<InvoiceView> {
    return apiClient
      .get<InvoiceView>(`${PATH}/${encodeURIComponent(id)}`)
      .then((response) => response.data)
  },

  close(id: string): Promise<InvoiceView> {
    return apiClient
      .patch<InvoiceView>(`${PATH}/${encodeURIComponent(id)}/close`)
      .then((response) => response.data)
  },
}
