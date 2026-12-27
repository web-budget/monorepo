import { apiClient } from './client'
import { createdId } from './createdId'
import type {
  ListCounts,
  FinancialPeriodCreation,
  FinancialPeriodCreationPreview,
  FinancialPeriodListView,
  FinancialPeriodResultView,
  FinancialPeriodView,
  FinancialPeriodCreateForm,
  ClosingSummaryView,
  FinancialPeriodUpdateForm,
  PagedResponse,
  PageQuery,
} from '@/types'

const PATH = '/financial/financial-periods'

export const financialPeriodsApi = {
  findAll(query: PageQuery): Promise<PagedResponse<FinancialPeriodListView>> {
    return apiClient
      .get<PagedResponse<FinancialPeriodListView>>(PATH, { params: query })
      .then((r) => r.data)
  },

  counts(query: PageQuery): Promise<ListCounts<'open' | 'closed'>> {
    return apiClient
      .get<ListCounts<'open' | 'closed'>>(`${PATH}/counts`, { params: query })
      .then((response) => response.data)
  },

  findById(id: string): Promise<FinancialPeriodView> {
    return apiClient.get<FinancialPeriodView>(`${PATH}/${id}`).then((r) => r.data)
  },

  create(form: FinancialPeriodCreateForm): Promise<FinancialPeriodCreation> {
    return apiClient
      .post<Pick<FinancialPeriodCreation, 'recurringLaunch'>>(PATH, form)
      .then((r) => ({
        id: createdId(r),
        recurringLaunch: r.data.recurringLaunch,
      }))
  },

  update(id: string, form: FinancialPeriodUpdateForm): Promise<FinancialPeriodView> {
    return apiClient.put<FinancialPeriodView>(`${PATH}/${id}`, form).then((r) => r.data)
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(`${PATH}/${id}`).then(() => undefined)
  },

  findClosing(id: string): Promise<ClosingSummaryView> {
    return apiClient
      .get<ClosingSummaryView>(`/financial/financial-periods/${id}/closing`)
      .then((r) => r.data)
  },

  close(id: string): Promise<FinancialPeriodResultView> {
    return apiClient
      .patch<FinancialPeriodResultView>(`/financial/financial-periods/${id}/close`)
      .then((r) => r.data)
  },

  reopen(id: string): Promise<void> {
    return apiClient.patch(`/financial/financial-periods/${id}/reopen`).then(() => undefined)
  },

  findCreationPreview(): Promise<FinancialPeriodCreationPreview> {
    return apiClient
      .get<FinancialPeriodCreationPreview>(`${PATH}/creation-preview`, { silent: true })
      .then((r) => r.data)
  },

  findResult(id: string): Promise<FinancialPeriodResultView> {
    return apiClient
      .get<FinancialPeriodResultView>(`/financial/financial-periods/${id}/result`)
      .then((r) => r.data)
  },
}
