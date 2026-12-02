import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invoicesApi } from '@/api/invoices'
import { useOpenInvoices } from '@/composables/useOpenInvoices'
import { pageOf, problem } from '@/test/crud'

vi.mock('@/api/invoices')

describe('useOpenInvoices', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('starts without anything missing', () => {
    expect(useOpenInvoices().missing.value).toEqual([])
  })

  it('looks for an open invoice of the card in each period, in parallel', async () => {
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([{ id: 'i-1' }] as never[]))
    const openInvoices = useOpenInvoices()

    await openInvoices.check('k-1', ['p-11', 'p-12'])

    expect(invoicesApi.findAll).toHaveBeenCalledWith({
      card: 'k-1',
      financialPeriod: 'p-11',
      statuses: ['OPEN'],
      size: 1,
    })
    expect(invoicesApi.findAll).toHaveBeenCalledWith({
      card: 'k-1',
      financialPeriod: 'p-12',
      statuses: ['OPEN'],
      size: 1,
    })
    expect(openInvoices.missing.value).toEqual([])
  })

  it('lists the periods that have no open invoice', async () => {
    vi.mocked(invoicesApi.findAll).mockImplementation(async ({ financialPeriod }) =>
      pageOf(financialPeriod === 'p-12' ? [] : ([{ id: 'i-1' }] as never[])),
    )
    const openInvoices = useOpenInvoices()

    await openInvoices.check('k-1', ['p-11', 'p-12'])

    expect(openInvoices.missing.value).toEqual(['p-12'])
  })

  it('clears the report when there is no card or no period', async () => {
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))
    const openInvoices = useOpenInvoices()
    await openInvoices.check('k-1', ['p-11'])
    expect(openInvoices.missing.value).toEqual(['p-11'])

    await openInvoices.check(null, ['p-11'])
    expect(openInvoices.missing.value).toEqual([])

    await openInvoices.check('k-1', ['p-11'])
    await openInvoices.check('k-1', [])
    expect(openInvoices.missing.value).toEqual([])
  })

  it('does not report a missing invoice when the lookup fails', async () => {
    vi.mocked(invoicesApi.findAll).mockRejectedValue(problem(500))
    const openInvoices = useOpenInvoices()

    await openInvoices.check('k-1', ['p-11'])

    expect(openInvoices.missing.value).toEqual([])
  })

  it('keeps only the answer of the latest check', async () => {
    let releaseFirst: (value: ReturnType<typeof pageOf>) => void = () => undefined
    vi.mocked(invoicesApi.findAll)
      .mockReturnValueOnce(new Promise((resolve) => (releaseFirst = resolve as never)))
      .mockResolvedValueOnce(pageOf([{ id: 'i-1' }] as never[]))
    const openInvoices = useOpenInvoices()

    const first = openInvoices.check('k-1', ['p-11'])
    await openInvoices.check('k-2', ['p-11'])
    releaseFirst(pageOf([]))
    await first

    expect(openInvoices.missing.value).toEqual([])
  })
})
