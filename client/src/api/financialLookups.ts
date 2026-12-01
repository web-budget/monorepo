import { apiClient } from './client'
import type {
  CardListView,
  CardView,
  ClassificationListView,
  CostCenterListView,
  PagedResponse,
  PageQuery,
} from '@/types'

const PATH = '/financial'

export const financialCardsApi = {
  findAll(query: PageQuery): Promise<PagedResponse<CardListView>> {
    return apiClient
      .get<PagedResponse<CardListView>>(`${PATH}/cards`, { params: query })
      .then((response) => response.data)
  },

  findById(id: string): Promise<CardView> {
    return apiClient
      .get<CardView>(`${PATH}/cards/${encodeURIComponent(id)}`)
      .then((response) => response.data)
  },
}

export const financialCostCentersApi = {
  findAll(query: PageQuery): Promise<PagedResponse<CostCenterListView>> {
    return apiClient
      .get<PagedResponse<CostCenterListView>>(`${PATH}/cost-centers`, { params: query })
      .then((response) => response.data)
  },
}

export const financialClassificationsApi = {
  findAll(query: PageQuery): Promise<PagedResponse<ClassificationListView>> {
    return apiClient
      .get<PagedResponse<ClassificationListView>>(`${PATH}/classifications`, { params: query })
      .then((response) => response.data)
  },
}
