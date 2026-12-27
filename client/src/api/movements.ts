import { apiClient } from './client'
import { createdId } from './createdId'
import type {
  ListCounts,
  BatchPaymentForm,
  MovementCreateForm,
  MovementListView,
  MovementQuery,
  MovementUpdateForm,
  MovementView,
  PagedResponse,
  PaymentForm,
} from '@/types'

const PATH = '/financial/movements'

function toParams(query: MovementQuery) {
  return {
    ...query,
    statuses: query.statuses?.join(','),
    financialPeriods: query.financialPeriods?.join(','),
  }
}

export const movementsApi = {
  findAll(query: MovementQuery): Promise<PagedResponse<MovementListView>> {
    return apiClient
      .get<PagedResponse<MovementListView>>(PATH, { params: toParams(query) })
      .then((response) => response.data)
  },

  counts(query: MovementQuery): Promise<ListCounts<'open' | 'paid'>> {
    return apiClient
      .get<ListCounts<'open' | 'paid'>>(`${PATH}/counts`, { params: toParams(query) })
      .then((response) => response.data)
  },

  findById(id: string): Promise<MovementView> {
    return apiClient.get<MovementView>(`${PATH}/${id}`).then((response) => response.data)
  },

  create(form: MovementCreateForm): Promise<string> {
    return apiClient.post(PATH, form).then(createdId)
  },

  update(id: string, form: MovementUpdateForm): Promise<MovementView> {
    return apiClient.put<MovementView>(`${PATH}/${id}`, form).then((response) => response.data)
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(`${PATH}/${id}`).then(() => undefined)
  },

  pay(id: string, form: PaymentForm): Promise<MovementView> {
    return apiClient
      .patch<MovementView>(`${PATH}/${id}/pay`, form)
      .then((response) => response.data)
  },

  informValue(id: string, value: number): Promise<MovementView> {
    return apiClient
      .patch<MovementView>(`${PATH}/${id}/value`, { value })
      .then((response) => response.data)
  },

  payAll(form: BatchPaymentForm): Promise<MovementView[]> {
    return apiClient.patch<MovementView[]>(`${PATH}/pay`, form).then((response) => response.data)
  },

  move(id: string, financialPeriod?: string): Promise<MovementView> {
    return apiClient
      .patch<MovementView>(`${PATH}/${id}/move`, financialPeriod ? { financialPeriod } : undefined)
      .then((response) => response.data)
  },

  undoPayment(id: string): Promise<MovementView> {
    return apiClient
      .patch<MovementView>(`${PATH}/${id}/undo-payment`)
      .then((response) => response.data)
  },
}
