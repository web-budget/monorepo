import { describe, expect, it } from 'vitest'
import type { UpcomingInvoiceView, WalletBalanceView } from '@/types'
import {
  balanceSplit,
  formatDayMonth,
  formatFullDate,
  groupBalances,
  hasShortfall,
  rulerWidth,
  typeBands,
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

describe('groupBalances', () => {
  const rows = [
    wallet({ id: 'p', name: 'Dinheiro', type: 'PERSONAL', totalBalance: 50 }),
    wallet({ id: 'z', name: 'Zeta', totalBalance: 55 }),
    wallet({ id: 'i', name: 'Corretora', type: 'INVESTMENT', totalBalance: 900 }),
    wallet({ id: 'a', name: 'Ágata', totalBalance: 10 }),
    wallet({ id: 'b', name: 'Beta', totalBalance: -12.4, active: false }),
  ]

  it('groups by type in the fixed order and sorts each group by name ignoring accents', () => {
    const groups = groupBalances(rows)

    expect(groups.map((group) => group.type)).toEqual(['BANK_ACCOUNT', 'INVESTMENT', 'PERSONAL'])
    expect(groups[0]!.wallets.map((row) => row.id)).toEqual(['a', 'b', 'z'])
  })

  it('leaves out the types without wallets', () => {
    const groups = groupBalances(rows.filter((row) => row.type === 'PERSONAL'))

    expect(groups.map((group) => group.type)).toEqual(['PERSONAL'])
    expect(groupBalances([])).toEqual([])
  })

  it('sums the subtotal in cents, counting the inactive and the negative', () => {
    const groups = groupBalances([
      wallet({ id: 'a', name: 'A', totalBalance: 0.1 }),
      wallet({ id: 'b', name: 'B', totalBalance: 0.2 }),
      wallet({ id: 'c', name: 'C', totalBalance: -0.3, active: false }),
    ])

    expect(groups[0]!.subtotal).toBe(0)
    expect(groupBalances(rows)[0]!.subtotal).toBe(52.6)
  })

  it('takes the largest total of the group, not of all wallets', () => {
    const groups = groupBalances(rows)

    expect(groups.map((group) => group.largest)).toEqual([55, 900, 50])
  })

  it('does not change the list it receives', () => {
    const copy = [...rows]

    groupBalances(rows)

    expect(rows).toEqual(copy)
  })
})

describe('rulerWidth', () => {
  it('measures the total against the largest of the group', () => {
    expect(rulerWidth(50, 200)).toBe(25)
    expect(rulerWidth(200, 200)).toBe(100)
  })

  it('never goes past the whole nor below zero', () => {
    expect(rulerWidth(300, 200)).toBe(100)
    expect(rulerWidth(-10, 200)).toBe(0)
    expect(rulerWidth(0, 200)).toBe(0)
  })

  it('is empty when the group has nothing positive', () => {
    expect(rulerWidth(10, 0)).toBe(0)
    expect(rulerWidth(-5, -5)).toBe(0)
  })
})

describe('balanceSplit', () => {
  it('divides the bar between the free balance and the piggy banks', () => {
    expect(balanceSplit(300, 100)).toEqual({ free: 75, compartments: 25 })
    expect(balanceSplit(100, 0)).toEqual({ free: 100, compartments: 0 })
  })

  it('ignores a negative part', () => {
    expect(balanceSplit(-50, 100)).toEqual({ free: 0, compartments: 100 })
  })

  it('has no bar when there is nothing positive', () => {
    expect(balanceSplit(0, 0)).toEqual({ free: 0, compartments: 0 })
    expect(balanceSplit(-5, 0)).toEqual({ free: 0, compartments: 0 })
  })
})

describe('typeBands', () => {
  const groupOf = (subtotal: number) =>
    groupBalances([wallet({ id: `w-${subtotal}`, totalBalance: subtotal })])[0]!
  const sharesOf = (subtotals: number[]) =>
    typeBands(subtotals.map(groupOf)).map((band) => band.share)

  it('shares the positive subtotals', () => {
    expect(sharesOf([300, 100])).toEqual([75, 25])
  })

  it('gives no band to a zero or negative subtotal', () => {
    expect(sharesOf([100, -40, 0])).toEqual([100, 0, 0])
  })

  it('gives no band at all when nothing is positive', () => {
    expect(sharesOf([-40, 0])).toEqual([0, 0])
    expect(typeBands([])).toEqual([])
  })

  it('keeps the group of each band', () => {
    const group = groupOf(50)

    expect(typeBands([group])[0]!.group).toBe(group)
  })
})

describe('dates', () => {
  it('writes the day and the month, and the whole date', () => {
    expect(formatDayMonth('2026-12-07')).toBe('07/12')
    expect(formatFullDate('2026-12-07')).toBe('07/12/2026')
  })
})
