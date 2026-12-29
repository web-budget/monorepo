import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { movementsApi } from '@/api/movements'
import { toMovementQuery, useMovementsStore } from '@/stores/movements'
import type { MovementListView, MovementView } from '@/types'
import { isHandled } from '@/utils/handledErrors'

vi.mock('@/api/movements')

const row = { id: 'm-1', name: 'Rent' } as MovementListView
const view = { id: 'm-1', name: 'Rent' } as MovementView
const page = { content: [row], page: { size: 25, number: 0, totalElements: 1, totalPages: 1 } }

describe('toMovementQuery', () => {
  const base = { filter: '', status: 'ALL', page: 0, size: 25, sort: 'createdOn,desc' }

  it('leaves out everything that is not filled', () => {
    expect(toMovementQuery(base, {})).toEqual({
      filter: undefined,
      statuses: undefined,
      type: undefined,
      costCenter: undefined,
      classification: undefined,
      overdue: undefined,
      financialPeriods: undefined,
      dueFrom: undefined,
      dueTo: undefined,
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
  })

  it('sends the due dates as the server filter has them', () => {
    expect(toMovementQuery(base, { dueFrom: '2026-11-01', dueTo: '2026-11-30' })).toMatchObject({
      dueFrom: '2026-11-01',
      dueTo: '2026-11-30',
    })
  })

  it('translates the filters to what the server understands', () => {
    expect(
      toMovementQuery(
        { ...base, filter: 'rent', status: 'OPEN' },
        { type: 'INCOME', costCenter: 'cc', classification: 'cl', overdue: 'true', period: 'p-1' },
      ),
    ).toMatchObject({
      filter: 'rent',
      statuses: ['OPEN'],
      type: 'INCOME',
      costCenter: 'cc',
      classification: 'cl',
      overdue: true,
      financialPeriods: ['p-1'],
    })
  })

  it('does not filter by period when all of them are asked for', () => {
    expect(toMovementQuery(base, { period: 'all' }).financialPeriods).toBeUndefined()
  })

  it('treats a missing status as all', () => {
    expect(toMovementQuery({ page: 0 }, {}).statuses).toBeUndefined()
  })
})

describe('useMovementsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('lists the movements with the filters of the store', async () => {
    vi.mocked(movementsApi.findAll).mockResolvedValue(page)
    const store = useMovementsStore()
    store.filters = { period: 'p-1' }

    await store.findAll()

    expect(movementsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ financialPeriods: ['p-1'], sort: 'createdOn,desc' }),
    )
    expect(store.pageResponse.content).toEqual([row])
  })

  it('counts every situation at once with the same filters and text', async () => {
    vi.mocked(movementsApi.counts).mockResolvedValue({ open: 2, paid: 1, total: 3 })
    const store = useMovementsStore()
    store.filters = { type: 'EXPENSE' }
    store.pageRequest.filterText = 'aluguel'
    store.pageRequest.status = 'PAID'

    await expect(store.counts()).resolves.toEqual({ OPEN: 2, PAID: 1, ALL: 3 })

    expect(movementsApi.counts).toHaveBeenCalledWith(
      expect.objectContaining({ filter: 'aluguel', statuses: undefined, type: 'EXPENSE' }),
    )
    expect(movementsApi.findAll).not.toHaveBeenCalled()
  })

  it('counts what a draft of filters would give, with the situation and the text of the bar', async () => {
    vi.mocked(movementsApi.findAll).mockResolvedValue(page)
    const store = useMovementsStore()
    store.pageRequest.filterText = 'aluguel'
    store.pageRequest.status = 'OPEN'
    store.pageRequest.current = 3

    await expect(store.countWith({ period: 'p-1', dueFrom: '2026-11-01' })).resolves.toBe(1)

    expect(movementsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: 'aluguel',
        statuses: ['OPEN'],
        financialPeriods: ['p-1'],
        dueFrom: '2026-11-01',
        page: 0,
        size: 1,
        sort: undefined,
      }),
    )
    expect(store.pageResponse.content).toEqual([])
    expect(store.loading).toBe(false)
  })

  it('counts nothing, without an error toast, when the count fails', async () => {
    const failure = new Error('boom')
    vi.mocked(movementsApi.findAll).mockRejectedValue(failure)
    const store = useMovementsStore()

    await expect(store.countWith({})).resolves.toBeNull()

    expect(isHandled(failure)).toBe(true)
  })

  it('loads, creates, updates and removes a movement', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(view)
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    vi.mocked(movementsApi.update).mockResolvedValue({ ...view, name: 'Rent 2' })
    vi.mocked(movementsApi.remove).mockResolvedValue(undefined)
    const store = useMovementsStore()

    await store.findOne('m-1')
    expect(store.movement).toEqual(view)

    await expect(
      store.create({
        name: 'Rent',
        type: 'EXPENSE',
        value: 1,
        financialPeriod: 'p',
        classification: 'cl',
        costCenter: 'cc',
      }),
    ).resolves.toBe('m-9')

    await store.update('m-1', {
      name: 'Rent 2',
      value: 1,
      financialPeriod: 'p',
      classification: 'cl',
      costCenter: 'cc',
    })
    expect(store.movement?.name).toBe('Rent 2')

    await store.remove('m-1')
    expect(store.movement).toBeNull()
  })

  it('pays a movement and undoes the payment, keeping the answer as the current one', async () => {
    vi.mocked(movementsApi.pay).mockResolvedValue({ ...view, status: 'PAID' })
    vi.mocked(movementsApi.undoPayment).mockResolvedValue({ ...view, status: 'OPEN' })
    vi.mocked(movementsApi.findById).mockResolvedValue(view)
    const store = useMovementsStore()
    await store.findOne('m-1')

    await store.pay('m-1', { wallet: 'w-1' })
    expect(movementsApi.pay).toHaveBeenCalledWith('m-1', { wallet: 'w-1' })
    expect(store.movement?.status).toBe('PAID')

    await store.undoPayment('m-1')
    expect(store.movement?.status).toBe('OPEN')
  })

  it('leaves the movement on the screen when another one answers', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue({ ...view, id: 'm-2' })
    vi.mocked(movementsApi.pay).mockResolvedValue({ ...view, status: 'PAID' })
    const store = useMovementsStore()
    await store.findOne('m-2')

    await store.pay('m-1', { wallet: 'w-1' })

    expect(store.movement?.id).toBe('m-2')
  })

  it('shows nothing of another movement while one is still loading', async () => {
    vi.mocked(movementsApi.findById).mockReturnValue(new Promise(() => {}))
    vi.mocked(movementsApi.pay).mockResolvedValue({ ...view, status: 'PAID' })
    const store = useMovementsStore()
    void store.findOne('m-2')

    await store.pay('m-1', { wallet: 'w-1' })

    expect(store.movement).toBeNull()
  })

  it('finds the card a recurring movement suggests, if any', async () => {
    const store = useMovementsStore()
    vi.mocked(movementsApi.findById).mockResolvedValueOnce({
      ...view,
      recurringMovement: { id: 'r-1', name: 'Celular', card: { id: 'k-1', name: 'Visa' } },
    })
    await expect(store.suggestedCardOf('m-1')).resolves.toBe('k-1')

    vi.mocked(movementsApi.findById).mockResolvedValueOnce({
      ...view,
      recurringMovement: { id: 'r-1', name: 'Aluguel', card: null },
    })
    await expect(store.suggestedCardOf('m-1')).resolves.toBeNull()

    vi.mocked(movementsApi.findById).mockResolvedValueOnce(view)
    await expect(store.suggestedCardOf('m-1')).resolves.toBeNull()
  })

  it('forgets the filters and the page when it is reset', async () => {
    vi.mocked(movementsApi.findAll).mockResolvedValue(page)
    const store = useMovementsStore()
    store.filters = { type: 'INCOME' }
    await store.findAll()

    store.reset()

    expect(store.filters).toEqual({})
    expect(store.pageResponse.content).toEqual([])
  })
})
