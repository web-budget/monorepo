import { apiClient } from './client'
import type { PageQuery, PagedResponse, WalletBalanceView, WalletBalancesView } from '@/types'

const PATH = '/financial/wallets'

export const walletBalancesApi = {
  findAll(query: PageQuery): Promise<PagedResponse<WalletBalanceView>> {
    return apiClient
      .get<PagedResponse<WalletBalanceView>>(PATH, { params: query })
      .then((response) => response.data)
  },

  balances(): Promise<WalletBalancesView> {
    return apiClient.get<WalletBalancesView>(`${PATH}/balances`).then((response) => response.data)
  },

  findById(id: string): Promise<WalletBalanceView> {
    return apiClient
      .get<WalletBalanceView>(`${PATH}/${encodeURIComponent(id)}`)
      .then((response) => response.data)
  },
}
