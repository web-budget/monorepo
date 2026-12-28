import { apiClient } from './client'
import type { AccumulatedView } from '@/types'

const PATH = '/financial/period-results'

export const periodResultsApi = {
  findAccumulated(): Promise<AccumulatedView> {
    return apiClient.get<AccumulatedView>(`${PATH}/accumulated`).then((response) => response.data)
  },
}
