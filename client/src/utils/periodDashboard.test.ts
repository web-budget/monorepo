import { describe, expect, it } from 'vitest'
import type { PeriodBudgetFigures, PeriodBudgetLine } from '@/types'
import { budgetRows, budgetTabOf, formatDate, hasSuggestions } from '@/utils/periodDashboard'

const EMPTY: PeriodBudgetFigures = { budget: null, used: 0, suggested: null }

function line(
  id: string,
  parent: string | null,
  expense: Partial<PeriodBudgetFigures> = {},
  income: Partial<PeriodBudgetFigures> = {},
): PeriodBudgetLine {
  return {
    costCenter: { id, name: id.toUpperCase(), parent },
    expense: { ...EMPTY, ...expense },
    income: { ...EMPTY, ...income },
  }
}

describe('budgetTabOf', () => {
  it('opens the income tab only for "income"', () => {
    expect(budgetTabOf('income')).toBe('income')
    expect(budgetTabOf('')).toBe('expense')
    expect(budgetTabOf('anything')).toBe('expense')
  })
})

describe('budgetRows', () => {
  const lines = [
    line('food', null, { budget: 800, used: 300 }),
    line('market', 'food', { used: 300 }),
    line('home', null, { used: 0 }),
    line('rent', 'home', {}, { budget: 50 }),
    line('salary', null, {}, { budget: 1000, used: 700 }),
    line('idle', null),
  ]

  it('walks the tree depth first with the depth of each row', () => {
    const rows = budgetRows(lines, 'expense')

    expect(rows.map((row) => [row.id, row.depth, row.hasChildren])).toEqual([
      ['food', 0, true],
      ['market', 1, false],
    ])
    expect(rows[0]!.figures.budget).toBe(800)
  })

  it('adds a direct row after the children when the parent spent more than they did', () => {
    const rows = budgetRows(
      [
        line('food', null, { budget: 800, used: 500 }),
        line('market', 'food', { used: 300 }),
        line('bakery', 'food', { used: 50 }),
      ],
      'expense',
    )

    expect(rows.map((row) => [row.id, row.depth, row.direct])).toEqual([
      ['food', 0, false],
      ['market', 1, false],
      ['bakery', 1, false],
      ['food:direct', 1, true],
    ])
    expect(rows[3]!.name).toBe('FOOD')
    expect(rows[3]!.hasChildren).toBe(false)
    expect(rows[3]!.figures).toEqual({ budget: null, used: 150, suggested: null })
  })

  it('counts only the direct children, which already hold their own subtree', () => {
    const rows = budgetRows(
      [
        line('food', null, { used: 500 }),
        line('market', 'food', { used: 400 }),
        line('fruit', 'market', { used: 400 }),
      ],
      'expense',
    )

    expect(rows.map((row) => row.id)).toEqual(['food', 'market', 'fruit', 'food:direct'])
    expect(rows[3]!.figures.used).toBe(100)
  })

  it('shows the direct row of a parent whose children have no use', () => {
    const rows = budgetRows(
      [line('food', null, { used: 120 }), line('market', 'food', { budget: 50 })],
      'expense',
    )

    expect(rows.map((row) => row.id)).toEqual(['food', 'market', 'food:direct'])
    expect(rows[0]!.hasChildren).toBe(true)
  })

  it('skips the direct row when the children add up to the parent, within half a cent', () => {
    const lines = [line('food', null, { used: 300.004 }), line('market', 'food', { used: 300 })]

    expect(budgetRows(lines, 'expense').map((row) => row.id)).toEqual(['food', 'market'])
  })

  it('never adds a direct row to a cost center without child lines', () => {
    expect(budgetRows([line('food', null, { used: 500 })], 'expense').map((row) => row.id)).toEqual(
      ['food'],
    )
  })

  it('builds the direct row on the income tab too', () => {
    const rows = budgetRows(
      [line('job', null, {}, { used: 900 }), line('extra', 'job', {}, { used: 200 })],
      'income',
    )

    expect(rows.map((row) => [row.id, row.figures.used])).toEqual([
      ['job', 900],
      ['extra', 200],
      ['job:direct', 700],
    ])
  })

  it('keeps a row that only has a descendant with figures and drops the empty ones', () => {
    const rows = budgetRows(lines, 'income')

    expect(rows.map((row) => row.id)).toEqual(['home', 'rent', 'salary'])
    expect(rows[0]!.hasChildren).toBe(true)
  })

  it('keeps a row that only has a suggestion', () => {
    const rows = budgetRows([line('travel', null, { suggested: 120 })], 'expense')

    expect(rows.map((row) => row.id)).toEqual(['travel'])
  })
})

describe('hasSuggestions', () => {
  it('is true when any line has a suggestion of either type', () => {
    expect(hasSuggestions([line('a', null)])).toBe(false)
    expect(hasSuggestions([line('a', null, { suggested: 10 })])).toBe(true)
    expect(hasSuggestions([line('a', null, {}, { suggested: 10 })])).toBe(true)
  })
})

describe('formatDate', () => {
  it('writes an ISO date as dd/mm/yyyy', () => {
    expect(formatDate('2026-11-05')).toBe('05/11/2026')
  })
})

describe('budgetRows with refunds', () => {
  it('keeps a cost center whose total is negative', () => {
    const rows = budgetRows([line('warranty', null, { used: -40 })], 'expense')

    expect(rows.map((row) => [row.id, row.figures.used])).toEqual([['warranty', -40]])
  })

  it('keeps the direct row of a parent whose own total is negative', () => {
    const rows = budgetRows(
      [line('car', null, { used: 60 }), line('fuel', 'car', { used: 100 })],
      'expense',
    )

    expect(rows.map((row) => [row.id, row.figures.used])).toEqual([
      ['car', 60],
      ['fuel', 100],
      ['car:direct', -40],
    ])
  })
})
