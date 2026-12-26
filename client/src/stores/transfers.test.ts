import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { transfersApi } from '@/api/transfers'
import { sanitizeTransferFilters, toTransferQuery, useTransfersStore } from '@/stores/transfers'
import { isHandled } from '@/utils/handledErrors'
import { createPageRequest } from '@/utils/pageRequest'
import type { TransferView } from '@/types'

vi.mock('@/api/transfers')

const transfer = { id: 't-1' } as TransferView

describe('useTransfersStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('loads a transfer and keeps it', async () => {
    vi.mocked(transfersApi.findById).mockResolvedValue(transfer)
    const store = useTransfersStore()

    await expect(store.findOne('t-1')).resolves.toEqual(transfer)

    expect(store.transfer).toEqual(transfer)
    expect(store.loading).toBe(false)
  })

  it('creates and gives back, returning the id of the new transfer', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-2')
    vi.mocked(transfersApi.giveBack).mockResolvedValue('t-3')
    const store = useTransfersStore()

    await expect(
      store.create({ fromWallet: 'a', toWallet: 'b', value: 1, description: null }),
    ).resolves.toBe('t-2')
    await expect(store.giveBack('t-2')).resolves.toBe('t-3')
  })

  it('stops loading when a call fails', async () => {
    vi.mocked(transfersApi.giveBack).mockRejectedValue(new Error('boom'))
    const store = useTransfersStore()

    await expect(store.giveBack('t-1')).rejects.toThrow('boom')
    expect(store.loading).toBe(false)
  })

  it('loads the page of transfers with the filters of the store', async () => {
    vi.mocked(transfersApi.findAll).mockResolvedValue({
      content: [transfer],
      page: { size: 25, number: 0, totalElements: 1, totalPages: 1 },
    })
    const store = useTransfersStore()
    store.filters = { origin: 'w-1', destination: 'w-2', from: '2026-11-01', minValue: '100.5' }

    await store.findAll()

    expect(transfersApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'w-1',
        destination: 'w-2',
        from: '2026-11-01',
        minValue: 100.5,
        page: 0,
      }),
    )
    expect(store.pageResponse.content).toEqual([transfer])
    expect(store.loading).toBe(false)
  })

  it('leaves out everything that is not filled', () => {
    expect(toTransferQuery(createPageRequest({ status: 'ALL' }), {})).toEqual({
      filter: undefined,
      origin: undefined,
      destination: undefined,
      from: undefined,
      to: undefined,
      minValue: undefined,
      maxValue: undefined,
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
  })

  it('sends the range of values as numbers and the dates as they are', () => {
    expect(
      toTransferQuery(createPageRequest({ status: 'ALL' }), {
        minValue: '100',
        maxValue: '500.25',
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    ).toMatchObject({ minValue: 100, maxValue: 500.25, from: '2026-11-01', to: '2026-11-30' })
  })

  it('drops a value of the URL that is not a number', () => {
    expect(sanitizeTransferFilters({ origin: 'w-1', minValue: 'abc', maxValue: '20' })).toEqual({
      origin: 'w-1',
      minValue: '',
      maxValue: '20',
    })
    expect(sanitizeTransferFilters({})).toEqual({ minValue: '', maxValue: '' })
  })

  it('counts the transfers of a set of filters without touching the page', async () => {
    vi.mocked(transfersApi.findAll).mockResolvedValue({
      content: [],
      page: { size: 1, number: 0, totalElements: 6, totalPages: 6 },
    })
    const store = useTransfersStore()
    store.pageRequest.filterText = 'aluguel'

    await expect(store.countWith({ origin: 'w-1', minValue: '100' })).resolves.toBe(6)

    expect(transfersApi.findAll).toHaveBeenCalledWith({
      filter: 'aluguel',
      origin: 'w-1',
      destination: undefined,
      from: undefined,
      to: undefined,
      minValue: 100,
      maxValue: undefined,
      page: 0,
      size: 1,
      sort: undefined,
    })
    expect(store.pageResponse.content).toEqual([])
    expect(store.loading).toBe(false)
  })

  it('counts nothing, without an error toast, when the count fails', async () => {
    const failure = new Error('boom')
    vi.mocked(transfersApi.findAll).mockRejectedValue(failure)
    const store = useTransfersStore()

    await expect(store.countWith({})).resolves.toBeNull()

    expect(isHandled(failure)).toBe(true)
  })

  it('forgets the transfer it had when the next load fails', async () => {
    vi.mocked(transfersApi.findById).mockResolvedValueOnce(transfer)
    const store = useTransfersStore()
    await store.findOne('t-1')
    vi.mocked(transfersApi.findById).mockRejectedValueOnce(new Error('boom'))

    await expect(store.findOne('t-1')).rejects.toThrow('boom')

    expect(store.transfer).toBeNull()
  })

  it('forgets the transfer when it is reset', async () => {
    vi.mocked(transfersApi.findById).mockResolvedValue(transfer)
    const store = useTransfersStore()
    await store.findOne('t-1')

    store.filters = { origin: 'w-1' }
    store.reset()

    expect(store.transfer).toBeNull()
    expect(store.filters).toEqual({})
    expect(store.pageResponse.content).toEqual([])
  })
})
