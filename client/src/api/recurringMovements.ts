import { apiClient } from './client'
import { createdId } from './createdId'
import type {
  ListCounts,
  PagedResponse,
  PageQuery,
  RecurringExtraLaunchForm,
  RecurringLaunchEntryView,
  RecurringLaunchItem,
  RecurringLaunchReport,
  RecurringMovementCreateForm,
  RecurringMovementQuery,
  RecurringMovementUpdateForm,
  RecurringMovementView,
  RecurringValueForm,
  RecurringValueView,
} from '@/types'

const PATH = '/financial/recurring-movements'

function toParams(query: RecurringMovementQuery) {
  return {
    ...query,
    valueKinds: query.valueKinds?.join(','),
    cards: query.cards?.join(','),
  }
}

export const recurringMovementsApi = {
  findAll(query: RecurringMovementQuery): Promise<PagedResponse<RecurringMovementView>> {
    return apiClient
      .get<PagedResponse<RecurringMovementView>>(PATH, { params: toParams(query) })
      .then((response) => response.data)
  },

  counts(query: RecurringMovementQuery): Promise<ListCounts<'active' | 'finished'>> {
    return apiClient
      .get<ListCounts<'active' | 'finished'>>(`${PATH}/counts`, { params: toParams(query) })
      .then((response) => response.data)
  },

  findById(id: string): Promise<RecurringMovementView> {
    return apiClient
      .get<RecurringMovementView>(`${PATH}/${encodeURIComponent(id)}`)
      .then((response) => response.data)
  },

  create(form: RecurringMovementCreateForm): Promise<string> {
    return apiClient.post(PATH, form).then(createdId)
  },

  update(id: string, form: RecurringMovementUpdateForm): Promise<RecurringMovementView> {
    return apiClient
      .put<RecurringMovementView>(`${PATH}/${encodeURIComponent(id)}`, form)
      .then((response) => response.data)
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(`${PATH}/${encodeURIComponent(id)}`).then(() => undefined)
  },

  readjust(id: string, form: RecurringValueForm): Promise<RecurringMovementView> {
    return apiClient
      .patch<RecurringMovementView>(`${PATH}/${encodeURIComponent(id)}/value`, form)
      .then((response) => response.data)
  },

  launch(financialPeriod: string, items: RecurringLaunchItem[]): Promise<RecurringLaunchReport> {
    return apiClient
      .post<RecurringLaunchReport>(`${PATH}/launch`, {
        financialPeriod,
        recurringMovements: items,
      })
      .then((response) => response.data)
  },

  launchExtra(id: string, form: RecurringExtraLaunchForm): Promise<RecurringLaunchReport> {
    return apiClient
      .post<RecurringLaunchReport>(`${PATH}/${encodeURIComponent(id)}/launch-extra`, form)
      .then((response) => response.data)
  },

  findLaunches(id: string, query: PageQuery): Promise<PagedResponse<RecurringLaunchEntryView>> {
    return apiClient
      .get<PagedResponse<RecurringLaunchEntryView>>(`${PATH}/${encodeURIComponent(id)}/launches`, {
        params: query,
      })
      .then((response) => response.data)
  },

  findValues(id: string, query: PageQuery): Promise<PagedResponse<RecurringValueView>> {
    return apiClient
      .get<PagedResponse<RecurringValueView>>(`${PATH}/${encodeURIComponent(id)}/values`, {
        params: query,
      })
      .then((response) => response.data)
  },
}
