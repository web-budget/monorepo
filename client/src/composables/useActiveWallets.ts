import { ref } from 'vue'
import { walletBalancesApi } from '@/api/walletBalances'
import type { WalletBalanceView } from '@/types'

const WALLETS_PAGE_SIZE = 100

export function useActiveWallets() {
  const wallets = ref<WalletBalanceView[]>([])

  async function load(status: 'ACTIVE' | 'ALL' = 'ACTIVE') {
    const page = await walletBalancesApi.findAll({
      status,
      size: WALLETS_PAGE_SIZE,
      sort: 'name,asc',
    })
    wallets.value = page.content
  }

  async function balanceOf(id: string): Promise<number> {
    return (await walletBalancesApi.findById(id)).currentBalance
  }

  return { wallets, load, balanceOf }
}
