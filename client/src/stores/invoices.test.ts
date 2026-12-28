import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cardPurchasesApi } from '@/api/cardPurchases'
import { invoicesApi } from '@/api/invoices'
import { toInvoiceQuery, useInvoicesStore } from '@/stores/invoices'
import type { CardPurchaseListView, InvoiceView } from '@/types'
import { isHandled } from '@/utils/handledErrors'
import { createPageRequest, toPageQuery } from '@/utils/pageRequest'

vi.mock('@/api/invoices')
vi.mock('@/api/cardPurchases')

const invoice = { id: 'i-1', status: 'OPEN', value: 10 } as InvoiceView
const page = { content: [invoice], page: { size: 25, number: 0, totalElements: 1, totalPages: 1 } }

describe('toInvoiceQuery', () => {
  const query = toPageQuery(createPageRequest({ status: 'ALL' }))

  it('leaves out what is not filled', () => {
    expect(toInvoiceQuery(query, {})).toEqual({
      card: undefined,
      financialPeriod: undefined,
      statuses: undefined,
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
  })

  it('translates the status and the filters, and reads "all periods" as no period', () => {
    expect(
      toInvoiceQuery({ ...query, status: 'PAID' }, { card: 'c-1', period: 'p-1' }),
    ).toMatchObject({
      card: 'c-1',
      financialPeriod: 'p-1',
      statuses: ['PAID'],
    })
    expect(toInvoiceQuery(query, { period: 'all' }).financialPeriod).toBeUndefined()
    expect(toInvoiceQuery({ ...query, status: undefined as never }, {}).statuses).toBeUndefined()
  })
})

describe('useInvoicesStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('loads the page with the filters of the store', async () => {
    vi.mocked(invoicesApi.findAll).mockResolvedValue(page)
    const store = useInvoicesStore()
    store.filters = { card: 'c-1' }

    await store.findAll()

    expect(invoicesApi.findAll).toHaveBeenCalledWith(expect.objectContaining({ card: 'c-1' }))
    expect(store.pageResponse.content).toEqual([invoice])
    expect(store.loading).toBe(false)
  })

  it('counts every situation at once with the filters, and gives up quietly on failure', async () => {
    vi.mocked(invoicesApi.counts).mockResolvedValueOnce({ open: 2, closed: 1, paid: 4, total: 7 })
    const store = useInvoicesStore()
    store.filters = { card: 'c-1', period: 'p-1' }
    store.pageRequest.status = 'PAID'

    await expect(store.counts()).resolves.toEqual({ OPEN: 2, CLOSED: 1, PAID: 4, ALL: 7 })
    expect(invoicesApi.counts).toHaveBeenCalledWith(
      expect.objectContaining({ card: 'c-1', financialPeriod: 'p-1', statuses: undefined }),
    )
    expect(invoicesApi.findAll).not.toHaveBeenCalled()

    const failure = new Error('boom')
    vi.mocked(invoicesApi.counts).mockRejectedValueOnce(failure)
    await expect(store.counts()).resolves.toBeNull()
    expect(isHandled(failure)).toBe(true)
  })

  it('loads one invoice, its purchases and closes it', async () => {
    vi.mocked(invoicesApi.findById).mockResolvedValue(invoice)
    vi.mocked(invoicesApi.close).mockResolvedValue({ ...invoice, status: 'CLOSED' })
    vi.mocked(cardPurchasesApi.findAll)
      .mockResolvedValueOnce({
        content: [{ id: 'cp-1' }, { id: 'cp-2' }] as CardPurchaseListView[],
        page: { size: 100, number: 0, totalElements: 3, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        content: [{ id: 'cp-3' }] as CardPurchaseListView[],
        page: { size: 100, number: 1, totalElements: 3, totalPages: 2 },
      })
    const store = useInvoicesStore()

    await store.findOne('i-1')
    expect(store.invoice).toEqual(invoice)

    await store.findPurchases('i-1')
    expect(cardPurchasesApi.findAll).toHaveBeenCalledTimes(2)
    expect(cardPurchasesApi.findAll).toHaveBeenNthCalledWith(1, {
      invoice: 'i-1',
      sort: 'purchasedOn,desc',
      size: 100,
      page: 0,
    })
    expect(cardPurchasesApi.findAll).toHaveBeenNthCalledWith(2, {
      invoice: 'i-1',
      sort: 'purchasedOn,desc',
      size: 100,
      page: 1,
    })
    expect(store.purchases.map((purchase) => purchase.id)).toEqual(['cp-1', 'cp-2', 'cp-3'])

    await store.close('i-1')
    expect(store.invoice?.status).toBe('CLOSED')
  })

  it('stops loading when a call fails and forgets everything on reset', async () => {
    vi.mocked(invoicesApi.close).mockRejectedValue(new Error('boom'))
    const store = useInvoicesStore()
    await expect(store.close('i-1')).rejects.toThrow('boom')
    expect(store.loading).toBe(false)

    store.filters = { card: 'c-1' }
    store.reset()

    expect(store.filters).toEqual({})
    expect(store.invoice).toBeNull()
    expect(store.pageResponse.content).toEqual([])
    expect(store.purchases).toEqual([])
  })
})

describe('invoices store closing another invoice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('keeps the invoice on screen when the closing of another one answers', async () => {
    vi.mocked(invoicesApi.findById).mockResolvedValue({ id: 'i-2', status: 'OPEN' } as never)
    vi.mocked(invoicesApi.close).mockResolvedValue({ id: 'i-1', status: 'CLOSED' } as never)
    const store = useInvoicesStore()
    await store.findOne('i-2')

    await store.close('i-1')

    expect(store.invoice?.id).toBe('i-2')
  })
})
