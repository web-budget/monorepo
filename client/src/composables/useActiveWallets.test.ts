import { describe, expect, it, vi } from 'vitest'
import { walletBalancesApi } from '@/api/walletBalances'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { pageOf } from '@/test/crud'
import type { WalletBalanceView } from '@/types'

vi.mock('@/api/walletBalances')

describe('useActiveWallets', () => {
  it('loads the active wallets by name', async () => {
    vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf([{ id: 'w-1' }] as never[]))
    const active = useActiveWallets()

    await active.load()

    expect(active.wallets.value).toEqual([{ id: 'w-1' }])
    expect(walletBalancesApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE', sort: 'name,asc' }),
    )
  })

  it('can load the wallets of every status', async () => {
    vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf([] as never[]))

    await useActiveWallets().load('ALL')

    expect(walletBalancesApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ALL' }),
    )
  })

  it('reads the balance of a wallet', async () => {
    vi.mocked(walletBalancesApi.findById).mockResolvedValue({
      currentBalance: 1234.5,
    } as WalletBalanceView)

    await expect(useActiveWallets().balanceOf('w-1')).resolves.toBe(1234.5)
  })
})
