import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { cardsApi } from '@/api/cards'
import type { CardListView, CardView } from '@/types'
import { useCardsStore } from './cards'

vi.mock('@/api/cards')

const row: CardListView = {
  id: 'c-1',
  name: 'Gold',
  lastFourDigits: '1234',
  invoicePaymentDay: 10,
  active: true,
  flag: 'Visa',
  wallet: null,
}
const view: CardView = { ...row }
const page = { content: [row], page: { size: 25, number: 0, totalElements: 1, totalPages: 1 } }

describe('useCardsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('lists active cards sorted by name', async () => {
    vi.mocked(cardsApi.findAll).mockResolvedValue(page)
    const store = useCardsStore()

    await store.findAll()

    expect(cardsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ACTIVE', sort: 'name,asc' }),
    )
    expect(store.pageResponse.content).toEqual([row])
  })

  it('creates, loads, edits and removes a card', async () => {
    vi.mocked(cardsApi.create).mockResolvedValue('new-id')
    vi.mocked(cardsApi.findById).mockResolvedValue(view)
    vi.mocked(cardsApi.update).mockResolvedValue({ ...view, flag: 'Master' })
    vi.mocked(cardsApi.remove).mockResolvedValue()
    const store = useCardsStore()

    await store.create({ name: 'Gold', lastFourDigits: '1234', invoicePaymentDay: 10 })
    expect(cardsApi.create).toHaveBeenCalledWith({
      name: 'Gold',
      lastFourDigits: '1234',
      invoicePaymentDay: 10,
    })

    await store.findOne('c-1')
    expect(store.card).toEqual(view)

    await store.update('c-1', {
      name: 'Gold',
      lastFourDigits: '1234',
      invoicePaymentDay: 10,
      active: true,
      flag: 'Master',
    })
    expect(store.card?.flag).toBe('Master')

    await store.remove('c-1')
    expect(store.card).toBeNull()
  })

  it('reset() clears the current card and the listing', async () => {
    vi.mocked(cardsApi.findAll).mockResolvedValue(page)
    vi.mocked(cardsApi.findById).mockResolvedValue(view)
    const store = useCardsStore()
    await store.findAll()
    await store.findOne('c-1')

    store.reset()

    expect(store.card).toBeNull()
    expect(store.pageResponse.content).toEqual([])
  })

  it('counts every registered card, or only those of the search when asked', async () => {
    vi.mocked(cardsApi.counts).mockResolvedValue({ active: 2, inactive: 1, total: 3 })
    const store = useCardsStore()
    store.pageRequest.filterText = 'gold'

    await expect(store.counts()).resolves.toEqual({ ACTIVE: 2, INACTIVE: 1, ALL: 3 })
    expect(cardsApi.counts).toHaveBeenLastCalledWith({ filter: '', status: 'ALL' })

    await store.counts(true)
    expect(cardsApi.counts).toHaveBeenLastCalledWith({ filter: 'gold', status: 'ALL' })
  })
})
