import { beforeEach, describe, expect, it, vi } from 'vitest'
import { walletsApi } from '@/api/wallets'
import { mountView, pageOf } from '@/test/crud'
import type { PageQuery, WalletListView } from '@/types'
import WalletListView_ from '@/views/registration/wallets/WalletListView.vue'

vi.mock('@/api/wallets')

const wallets: WalletListView[] = [
  {
    id: 'w-1',
    name: 'Conta corrente',
    type: 'BANK_ACCOUNT',
    bank: 'Banco',
    agency: '123',
    number: '456',
    active: true,
  },
  {
    id: 'w-2',
    name: 'Carteira',
    type: 'PERSONAL',
    bank: null,
    agency: null,
    number: null,
    active: true,
  },
]

async function render(location?: string) {
  vi.mocked(walletsApi.findAll).mockImplementation((query: PageQuery) =>
    Promise.resolve(query.size === 1 ? pageOf([], 2) : pageOf(wallets)),
  )
  return mountView(WalletListView_, 'wallets', {}, {}, location)
}

describe('WalletListView registration columns', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('shows the bank, the agency and account in mono and a dash without a bank', async () => {
    const { wrapper } = await render()

    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.text()).toContain('Banco')
    expect(first!.find('.font-mono').text()).toBe('123 / 456')
    expect(second!.text()).toContain('—')
    expect(second!.find('.font-mono').text()).toBe('—')
  })

  it('does not accept a balance order from a link', async () => {
    await render('/wallets?sort=totalBalance,desc')

    const listing = vi.mocked(walletsApi.findAll).mock.calls.find(([query]) => query.size !== 1)!
    expect(listing[0].sort).toBe('name,asc')
  })
})
