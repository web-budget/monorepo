import { describe, expect, it } from 'vitest'
import type { UpcomingInvoiceView, WalletBalanceView } from '@/types'
import {
  formatDayMonth,
  formatFullDate,
  hasShortfall,
  sortBalances,
  uncoveredInvoices,
} from './walletBalances'

function invoice(id: string, dueDate: string, value: number): UpcomingInvoiceView {
  return {
    id,
    card: { id: `c-${id}`, name: `Cartão ${id}`, lastFourDigits: '1234' },
    dueDate,
    value,
    status: 'CLOSED',
  }
}

function wallet(overrides: Partial<WalletBalanceView> = {}): WalletBalanceView {
  return {
    id: 'w-1',
    name: 'Conta',
    type: 'BANK_ACCOUNT',
    active: true,
    currentBalance: 0,
    compartmentsBalance: 0,
    totalBalance: 0,
    compartmentCount: 0,
    ...overrides,
  }
}

function withInvoices(currentBalance: number, items: UpcomingInvoiceView[]) {
  const total = items.reduce((sum, item) => sum + item.value, 0)
  return wallet({
    currentBalance,
    upcomingInvoices: {
      total,
      shortfall: Math.max(0, total - currentBalance),
      until: '2026-12-11',
      items,
    },
  })
}

describe('hasShortfall', () => {
  it('is true only when the server says the free balance falls short', () => {
    expect(hasShortfall(withInvoices(100, [invoice('a', '2026-12-07', 860)]))).toBe(true)
    expect(hasShortfall(withInvoices(900, [invoice('a', '2026-12-07', 860)]))).toBe(false)
    expect(hasShortfall(wallet())).toBe(false)
    expect(hasShortfall(wallet({ upcomingInvoices: null }))).toBe(false)
  })
})

describe('uncoveredInvoices', () => {
  it('says how much of the only invoice the free balance leaves uncovered', () => {
    const result = uncoveredInvoices(withInvoices(320, [invoice('a', '2026-12-07', 860)]))

    expect(result.map(({ invoice: item, shortfall }) => [item.id, shortfall])).toEqual([['a', 540]])
  })

  it('covers the earliest invoices first and leaves out the ones the balance pays', () => {
    const result = uncoveredInvoices(
      withInvoices(1000, [
        invoice('late', '2026-12-10', 500),
        invoice('early', '2026-12-02', 700),
        invoice('middle', '2026-12-05', 600),
      ]),
    )

    expect(result.map(({ invoice: item, shortfall }) => [item.id, shortfall])).toEqual([
      ['middle', 300],
      ['late', 500],
    ])
  })

  it('counts a negative free balance as money that is missing', () => {
    const result = uncoveredInvoices(withInvoices(-40, [invoice('a', '2026-12-07', 100)]))

    expect(result[0]!.shortfall).toBe(100)
  })

  it('adds up to the shortfall the server computed', () => {
    const items = [invoice('a', '2026-12-02', 333.33), invoice('b', '2026-12-04', 450.1)]
    const current = withInvoices(120.5, items)

    const total = uncoveredInvoices(current).reduce((sum, item) => sum + item.shortfall, 0)

    expect(total).toBeCloseTo(current.upcomingInvoices!.shortfall, 2)
  })

  it('does not invent an uncovered invoice out of the floating point error', () => {
    const result = uncoveredInvoices(
      withInvoices(1000.3, [invoice('a', '2026-12-02', 500.1), invoice('b', '2026-12-04', 500.2)]),
    )

    expect(result).toEqual([])
  })

  it('has nothing without upcoming invoices', () => {
    expect(uncoveredInvoices(wallet())).toEqual([])
    expect(uncoveredInvoices(wallet({ upcomingInvoices: null }))).toEqual([])
  })
})

describe('sortBalances', () => {
  const rows = [
    wallet({
      id: 'b',
      name: 'Ágata',
      currentBalance: 10,
      compartmentsBalance: 0,
      totalBalance: 10,
    }),
    wallet({ id: 'a', name: 'Zeta', currentBalance: 5, compartmentsBalance: 50, totalBalance: 55 }),
    wallet({ id: 'c', name: 'Beta', currentBalance: 5, compartmentsBalance: 20, totalBalance: 25 }),
  ]

  it('sorts by name ignoring the accents', () => {
    expect(sortBalances(rows, 'name', 'asc').map((row) => row.id)).toEqual(['b', 'c', 'a'])
    expect(sortBalances(rows, 'name', 'desc').map((row) => row.id)).toEqual(['a', 'c', 'b'])
  })

  it('sorts by value and breaks the ties by name', () => {
    expect(sortBalances(rows, 'currentBalance', 'asc').map((row) => row.id)).toEqual([
      'c',
      'a',
      'b',
    ])
    expect(sortBalances(rows, 'compartmentsBalance', 'desc').map((row) => row.id)).toEqual([
      'a',
      'c',
      'b',
    ])
    expect(sortBalances(rows, 'totalBalance', 'asc').map((row) => row.id)).toEqual(['b', 'c', 'a'])
  })

  it('does not change the list it receives', () => {
    const copy = [...rows]

    sortBalances(rows, 'totalBalance', 'desc')

    expect(rows).toEqual(copy)
  })
})

describe('dates', () => {
  it('writes the day and the month, and the whole date', () => {
    expect(formatDayMonth('2026-12-07')).toBe('07/12')
    expect(formatFullDate('2026-12-07')).toBe('07/12/2026')
  })
})
