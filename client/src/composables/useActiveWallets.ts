import { ref } from 'vue'
import { walletBalancesApi } from '@/api/walletBalances'
import { usePending } from '@/composables/usePending'
import type { WalletBalanceView } from '@/types'

const WALLETS_PAGE_SIZE = 100

export function useActiveWallets() {
  const wallets = ref<WalletBalanceView[]>([])

  const loadLatest = usePending().latestOnly()

  let settled: Promise<unknown> = Promise.resolve()
  let outdated = false

  async function load(status: 'ACTIVE' | 'ALL' = 'ACTIVE') {
    const request = loadLatest(
      () => walletBalancesApi.findAll({ status, size: WALLETS_PAGE_SIZE, sort: 'name,asc' }),
      (page) => {
        wallets.value = page.content
      },
    )
    settled = request.then(
      () => (outdated = false),
      () => (outdated = true),
    )
    await request
  }

  async function balanceOf(id: string): Promise<number> {
    await settled
    const listed = outdated ? undefined : wallets.value.find((wallet) => wallet.id === id)
    return (listed ?? (await walletBalancesApi.findById(id))).currentBalance
  }

  return { wallets, load, balanceOf }
}
