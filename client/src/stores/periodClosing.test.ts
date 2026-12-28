import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import { movementsApi } from '@/api/movements'
import { periodResultsApi } from '@/api/periodResults'
import { usePeriodClosingStore } from '@/stores/periodClosing'
import { deferred } from '@/test/deferred'
import type { ClosingSummaryView } from '@/types'

vi.mock('@/api/financialPeriods')
vi.mock('@/api/invoices')
vi.mock('@/api/movements')
vi.mock('@/api/periodResults')

const summary = {
  canClose: true,
  invoices: [{ id: 'i-1' }],
} as ClosingSummaryView
const result = {
  revenues: 1,
  expenses: 1,
  result: 0,
  recorded: false,
  toPay: 0,
  overdueExpenses: 0,
  paidOnCard: 0,
}
const accumulated = { recorded: 0, provisional: 0, accumulated: 0, provisionalPeriods: [] }

function page(content: object[]) {
  return {
    content,
    page: { size: 100, number: 0, totalElements: content.length, totalPages: 1 },
  } as never
}

function serveLoad(movementIds = ['m-1', 'm-2']) {
  vi.mocked(financialPeriodsApi.findClosing).mockResolvedValue(summary)
  vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
  vi.mocked(periodResultsApi.findAccumulated).mockResolvedValue(accumulated)
  vi.mocked(movementsApi.findAll).mockResolvedValue(page(movementIds.map((id) => ({ id }))))
}

describe('usePeriodClosingStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('loads everything the closing screen needs for a period', async () => {
    serveLoad()
    const store = usePeriodClosingStore()

    await store.load('p-1')

    expect(store.summary).toEqual(summary)
    expect(store.result).toEqual(result)
    expect(store.accumulated).toEqual(accumulated)
    expect(store.pendencies.map((movement) => movement.id)).toEqual(['m-1', 'm-2'])
    expect(store.invoices.map((invoice) => invoice.id)).toEqual(['i-1'])
    expect(movementsApi.findAll).toHaveBeenCalledWith({
      statuses: ['OPEN'],
      financialPeriods: ['p-1'],
      size: 100,
      page: 0,
      sort: 'dueDate,asc',
    })
    expect(store.loading).toBe(false)
  })

  it('brings every pending movement, beyond the first page', async () => {
    serveLoad()
    vi.mocked(movementsApi.findAll).mockImplementation((query) =>
      Promise.resolve({
        content: [{ id: `m-${query.page}` }],
        page: { size: 100, number: query.page, totalElements: 101, totalPages: 2 },
      } as never),
    )
    const store = usePeriodClosingStore()

    await store.load('p-1')

    expect(store.pendencies.map((movement) => movement.id)).toEqual(['m-0', 'm-1'])
  })

  it('stops loading when the load fails', async () => {
    serveLoad()
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValue(new Error('boom'))
    const store = usePeriodClosingStore()

    await expect(store.load('p-1')).rejects.toThrow('boom')

    expect(store.loading).toBe(false)
  })

  it('no longer takes a period as loaded after it cannot be read again', async () => {
    serveLoad()
    const store = usePeriodClosingStore()
    await store.load('p-1')
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValue(new Error('boom'))

    await expect(store.load('p-1')).rejects.toThrow('boom')

    expect(store.loadedPeriod).toBe('')
  })

  it('keeps the period loaded when a reading from before a reset fails after it', async () => {
    serveLoad()
    const late = deferred<ClosingSummaryView>()
    vi.mocked(financialPeriodsApi.findClosing).mockImplementationOnce(() => late.promise)
    const store = usePeriodClosingStore()
    const forgotten = store.load('p-1')
    store.reset()
    await store.load('p-2')

    late.reject(new Error('boom'))
    await expect(forgotten).rejects.toThrow('boom')

    expect(store.loadedPeriod).toBe('p-2')
  })

  it('moves a movement, closes the period and closes an invoice', async () => {
    vi.mocked(movementsApi.move).mockResolvedValue({} as never)
    vi.mocked(financialPeriodsApi.close).mockResolvedValue({ ...result, recorded: true })
    vi.mocked(invoicesApi.close).mockResolvedValue({ id: 'i-1' } as never)
    const store = usePeriodClosingStore()

    await store.move('m-1', 'p-2')
    await expect(store.close('p-1')).resolves.toEqual({ ...result, recorded: true })
    await store.closeInvoice('i-1')

    expect(movementsApi.move).toHaveBeenCalledWith('m-1', 'p-2')
    expect(financialPeriodsApi.close).toHaveBeenCalledWith('p-1')
    expect(invoicesApi.close).toHaveBeenCalledWith('i-1')
  })

  it('forgets everything on reset', async () => {
    serveLoad(['m-1'])
    const store = usePeriodClosingStore()
    await store.load('p-1')

    store.reset()

    expect(store.summary).toBeNull()
    expect(store.result).toBeNull()
    expect(store.accumulated).toBeNull()
    expect(store.pendencies).toEqual([])
    expect(store.invoices).toEqual([])
  })
})
