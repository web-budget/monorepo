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

  it('takes the balance of a listed wallet from the list', async () => {
    vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
      pageOf([{ id: 'w-1', currentBalance: 80 }] as never[]),
    )
    const active = useActiveWallets()
    await active.load()

    await expect(active.balanceOf('w-1')).resolves.toBe(80)
    expect(walletBalancesApi.findById).not.toHaveBeenCalled()
  })

  it('reads the balance of a wallet out of the list', async () => {
    vi.mocked(walletBalancesApi.findById).mockResolvedValue({
      currentBalance: 1234.5,
    } as WalletBalanceView)

    await expect(useActiveWallets().balanceOf('w-1')).resolves.toBe(1234.5)
  })

  it('waits for the list being loaded before telling a balance', async () => {
    let answer: (value: never) => void = () => undefined
    vi.mocked(walletBalancesApi.findAll).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    )
    const active = useActiveWallets()
    void active.load()

    const balance = active.balanceOf('w-1')
    answer(pageOf([{ id: 'w-1', currentBalance: 70 }] as never[]) as never)

    await expect(balance).resolves.toBe(70)
    expect(walletBalancesApi.findById).not.toHaveBeenCalled()
  })

  it('asks for the balance when the list could not be loaded again', async () => {
    vi.mocked(walletBalancesApi.findAll).mockResolvedValueOnce(
      pageOf([{ id: 'w-1', currentBalance: 80 }] as never[]),
    )
    vi.mocked(walletBalancesApi.findById).mockResolvedValue({ currentBalance: 55 } as never)
    const active = useActiveWallets()
    await active.load()
    vi.mocked(walletBalancesApi.findAll).mockRejectedValueOnce(new Error('offline'))

    await expect(active.load()).rejects.toThrow('offline')

    await expect(active.balanceOf('w-1')).resolves.toBe(55)
  })
})
