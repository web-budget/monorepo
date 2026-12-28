import { describe, expect, it } from 'vitest'
import type { FinancialPeriodListView } from '@/types'
import {
  accumulatedUntil,
  monthOf,
  oldestExpired,
  oldestOpen,
  periodMonthName,
  periodLabel,
} from '@/utils/periods'

function period(
  id: string,
  startingAt: string,
  endingAt: string,
  status: 'OPEN' | 'CLOSED',
  expired: boolean,
): FinancialPeriodListView {
  return { id, name: id, startingAt, endingAt, status, expired, reopenable: false, result: null }
}

const october = period('october', '2026-10-01', '2026-10-31', 'OPEN', true)
const september = period('september', '2026-09-01', '2026-09-30', 'OPEN', true)
const november = period('november', '2026-11-01', '2026-11-30', 'OPEN', false)
const august = period('august', '2026-08-01', '2026-08-31', 'CLOSED', false)

describe('periodLabel', () => {
  const translate = (key: string) => key.split('.').pop()!

  it('marks an expired period and a closed one, and leaves the others with the name', () => {
    expect(periodLabel(translate, { name: 'Outubro', expired: true, status: 'OPEN' })).toBe(
      'Outubro · expired',
    )
    expect(periodLabel(translate, { name: 'Setembro', expired: false, status: 'CLOSED' })).toBe(
      'Setembro · closed-short',
    )
    expect(periodLabel(translate, { name: 'Novembro', expired: false })).toBe('Novembro')
  })
})

describe('oldestOpen', () => {
  it('finds the open period that ended first, expired or not', () => {
    expect(oldestOpen([november, october, september, august])?.id).toBe('september')
    expect(oldestOpen([november, august])?.id).toBe('november')
  })

  it('has nothing without open periods', () => {
    expect(oldestOpen([august])).toBeUndefined()
    expect(oldestOpen([])).toBeUndefined()
  })
})

describe('oldestExpired', () => {
  it('finds the open expired period that ended first', () => {
    expect(oldestExpired([october, september, november])?.id).toBe('september')
  })

  it('ignores closed and unexpired periods', () => {
    expect(oldestExpired([november, august])).toBeUndefined()
  })
})

describe('periodMonthName', () => {
  it('names the month the period ends in, capitalised, in the locale', () => {
    expect(periodMonthName('2026-10-31', 'pt-BR')).toBe('Outubro')
    expect(periodMonthName('2026-10-31', 'en-US')).toBe('October')
  })
})

describe('monthOf', () => {
  it('keeps only the month of a period name', () => {
    expect(monthOf('Outubro de 2026')).toBe('Outubro')
  })

  it('keeps a name that has no year, and an empty one', () => {
    expect(monthOf('Outubro')).toBe('Outubro')
    expect(monthOf(undefined)).toBe('')
  })
})

describe('accumulatedUntil', () => {
  const accumulated = {
    recorded: 0.1,
    provisional: 0,
    accumulated: 0,
    provisionalPeriods: [
      { financialPeriod: october, result: 0.2 },
      { financialPeriod: november, result: 5300 },
    ],
  }

  it('adds the recorded result to the open periods up to the one being closed', () => {
    expect(accumulatedUntil(accumulated, '2026-10-01')).toBe(0.3)
    expect(accumulatedUntil(accumulated, '2026-11-01')).toBe(5300.3)
  })

  it('leaves out the open periods that start after the one being closed', () => {
    expect(accumulatedUntil(accumulated, '2026-09-01')).toBe(0.1)
  })

  it('keeps the total of the server when no period is chosen', () => {
    expect(accumulatedUntil({ ...accumulated, accumulated: 7 }, undefined)).toBe(7)
  })

  it('is zero before the accumulated loads', () => {
    expect(accumulatedUntil(null, '2026-10-01')).toBe(0)
  })
})
