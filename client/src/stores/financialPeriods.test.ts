import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { periodResultsApi } from '@/api/periodResults'
import { movementsApi } from '@/api/movements'
import type { FinancialPeriodListView, FinancialPeriodView } from '@/types'
import { useFinancialPeriodsStore } from './financialPeriods'

vi.mock('@/api/financialPeriods')
vi.mock('@/api/periodResults')
vi.mock('@/api/movements')

const row: FinancialPeriodListView = {
  id: 'fp-1',
  name: '01/2026',
  startingAt: '2026-01-01',
  endingAt: '2026-01-31',
  status: 'OPEN',
  expired: false,
  reopenable: false,
  result: null,
}
const view: FinancialPeriodView = { ...row, revenuesGoal: 1000, expensesGoal: 800 }
const report = { launched: [{ recurringMovement: 'r-1' }], skipped: [] } as never
const page = { content: [row], page: { size: 25, number: 0, totalElements: 1, totalPages: 1 } }

describe('useFinancialPeriodsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('lists open periods, newest first, by default', async () => {
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(page)
    const store = useFinancialPeriodsStore()

    await store.findAll()

    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith({
      filter: '',
      status: 'OPEN',
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
    expect(store.pageResponse.content).toEqual([row])
  })

  it('lists accounted periods when the filter asks for them', async () => {
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(page)
    const store = useFinancialPeriodsStore()
    store.pageRequest.status = 'CLOSED'

    await store.findAll()

    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'CLOSED' }),
    )
  })

  it('creates, loads, edits and removes a period', async () => {
    vi.mocked(financialPeriodsApi.create).mockResolvedValue({
      id: 'new-id',
      recurringLaunch: report,
    })
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(view)
    vi.mocked(financialPeriodsApi.update).mockResolvedValue({ ...view, expensesGoal: 900 })
    vi.mocked(financialPeriodsApi.remove).mockResolvedValue()
    const store = useFinancialPeriodsStore()

    await expect(
      store.create({ name: '01/2026', startingAt: '2026-01-01', endingAt: '2026-01-31' }),
    ).resolves.toBe('new-id')
    expect(store.recurringLaunch).toEqual(report)
    expect(financialPeriodsApi.create).toHaveBeenCalledWith({
      name: '01/2026',
      startingAt: '2026-01-01',
      endingAt: '2026-01-31',
    })

    await store.findOne('fp-1')
    expect(store.financialPeriod).toEqual(view)

    await store.update('fp-1', { name: '01/2026', expensesGoal: 900 })
    expect(store.financialPeriod?.expensesGoal).toBe(900)

    await store.remove('fp-1')
    expect(store.financialPeriod).toBeNull()
  })

  it('keeps what the creation launched until it is reset', async () => {
    vi.mocked(financialPeriodsApi.create).mockResolvedValue({ id: 'x', recurringLaunch: report })
    const store = useFinancialPeriodsStore()

    await store.create({ name: 'a', startingAt: '2026-01-01', endingAt: '2026-01-31' })
    expect(store.recurringLaunch).toEqual(report)

    store.reset()
  })

  it('reset() goes back to the open periods filter', async () => {
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(page)
    const store = useFinancialPeriodsStore()
    store.pageRequest.status = 'ALL'
    await store.findAll()

    store.reset()

    expect(store.recurringLaunch).toEqual({ launched: [], skipped: [] })
    expect(store.pageRequest.status).toBe('OPEN')
    expect(store.pageResponse.content).toEqual([])
  })

  it('loads the results of the closed periods of the page and which one closed last', async () => {
    vi.mocked(periodResultsApi.findAll).mockResolvedValue({
      content: [{ id: 'r-1', financialPeriod: { id: 'fp-9' }, result: 10 }] as never,
      page: { size: 100, number: 0, totalElements: 1, totalPages: 1 },
    })
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({
      content: [{ id: 'fp-9' }] as never,
      page: { size: 1, number: 0, totalElements: 1, totalPages: 1 },
    })
    const store = useFinancialPeriodsStore()
    const closed = (id: string, endingAt: string) => ({ id, endingAt, status: 'CLOSED' }) as never

    await store.loadClosedInformation([
      closed('fp-8', '2026-02-28'),
      closed('fp-9', '2026-03-31'),
      row,
    ])

    expect(periodResultsApi.findAll).toHaveBeenCalledWith({
      from: '2026-02-28',
      to: '2026-03-31',
      size: 100,
    })
    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith({
      status: 'CLOSED',
      size: 1,
      sort: 'endingAt,desc',
    })
    expect(Object.keys(store.results)).toEqual(['fp-9'])
    expect(store.lastClosedId).toBe('fp-9')

    await store.loadClosedInformation([row])
    expect(store.results).toEqual({})
    expect(store.lastClosedId).toBeNull()
  })

  it('has no last closed period when the server finds none', async () => {
    vi.mocked(periodResultsApi.findAll).mockResolvedValue({ ...page, content: [] } as never)
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({ ...page, content: [] })
    const store = useFinancialPeriodsStore()

    await store.loadClosedInformation([{ ...row, status: 'CLOSED' }])

    expect(store.lastClosedId).toBeNull()
  })

  it('finds the id of the last closed period, if there is one', async () => {
    const store = useFinancialPeriodsStore()
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValueOnce({ ...page, content: [] })
    await expect(store.findLastClosedId()).resolves.toBeNull()

    vi.mocked(financialPeriodsApi.findAll).mockResolvedValueOnce({
      ...page,
      content: [{ id: 'fp-3' }] as never,
    })
    await expect(store.findLastClosedId()).resolves.toBe('fp-3')
  })

  it('closes and reopens a period', async () => {
    vi.mocked(financialPeriodsApi.close).mockResolvedValue({
      revenues: 1,
      expenses: 1,
      result: 0,
      recorded: true,
      toPay: 0,
      overdueExpenses: 0,
      paidOnCard: 0,
    })
    vi.mocked(financialPeriodsApi.reopen).mockResolvedValue(undefined)
    const store = useFinancialPeriodsStore()

    await expect(store.close('fp-1')).resolves.toMatchObject({ recorded: true })
    await store.reopen('fp-1')

    expect(financialPeriodsApi.reopen).toHaveBeenCalledWith('fp-1')
  })

  it('forgets the results on reset', async () => {
    vi.mocked(periodResultsApi.findAll).mockResolvedValue({
      content: [{ id: 'r-1', financialPeriod: { id: 'fp-9' } }] as never,
      page: { size: 100, number: 0, totalElements: 1, totalPages: 1 },
    })
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(page)
    const store = useFinancialPeriodsStore()
    await store.loadClosedInformation([{ ...row, status: 'CLOSED' }])

    store.reset()

    expect(store.results).toEqual({})
    expect(store.lastClosedId).toBeNull()
  })

  it('finds only the expired open periods', async () => {
    const expired = { ...row, id: 'fp-2', expired: true }
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({ ...page, content: [row, expired] })
    const store = useFinancialPeriodsStore()

    await expect(store.findExpired()).resolves.toEqual([expired])
    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith({ status: 'OPEN', size: 100 })
  })

  it('proposes the dates of the period after the last one, or of the current month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 24))
    const store = useFinancialPeriodsStore()

    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({
      ...page,
      content: [{ ...row, endingAt: '2026-12-31' }],
    })
    await expect(store.findNextDates()).resolves.toEqual({
      startingAt: '2027-01-01',
      endingAt: '2027-01-31',
    })
    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith({
      status: 'ALL',
      size: 1,
      sort: 'endingAt,desc',
    })

    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({ ...page, content: [] })
    await expect(store.findNextDates()).resolves.toEqual({
      startingAt: '2026-11-01',
      endingAt: '2026-11-30',
    })
    vi.useRealTimers()
  })

  it('counts the launched, open and paid movements of a period', async () => {
    vi.mocked(movementsApi.findAll).mockImplementation((query) => {
      const totals = { OPEN: 4, PAID: 3 } as Record<string, number>
      const total = query.statuses ? (totals[query.statuses[0]!] ?? 0) : 7
      return Promise.resolve({
        content: [],
        page: { size: 1, number: 0, totalElements: total, totalPages: total },
      })
    })
    const store = useFinancialPeriodsStore()

    await expect(store.findMovementCounts('fp-1')).resolves.toEqual({
      launched: 7,
      open: 4,
      paid: 3,
    })
    expect(movementsApi.findAll).toHaveBeenCalledWith({
      financialPeriods: ['fp-1'],
      statuses: ['PAID'],
      size: 1,
    })
  })

  it('counts the periods that match the search', async () => {
    vi.mocked(financialPeriodsApi.counts).mockResolvedValue({ open: 2, closed: 1, total: 3 })
    const store = useFinancialPeriodsStore()
    store.pageRequest.filterText = 'jan'

    await expect(store.counts()).resolves.toEqual({ OPEN: 2, CLOSED: 1, ALL: 3 })

    expect(financialPeriodsApi.counts).toHaveBeenCalledWith({ filter: 'jan', status: 'ALL' })
  })
})
