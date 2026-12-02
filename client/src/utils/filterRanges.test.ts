import { describe, expect, it } from 'vitest'
import { dateRangeText, moneyRangeText, type RangeWords } from '@/utils/filterRanges'

const words: RangeWords = { between: 'a', startingAt: 'a partir de', upTo: 'até' }
const format = (amount: number) => `R$ ${amount.toFixed(2).replace('.', ',')}`

describe('moneyRangeText', () => {
  it('writes both ends, only the minimum or only the maximum', () => {
    expect(moneyRangeText('100', '500', format, words)).toBe('R$ 100,00 a R$ 500,00')
    expect(moneyRangeText('100', undefined, format, words)).toBe('a partir de R$ 100,00')
    expect(moneyRangeText('', '500.5', format, words)).toBe('até R$ 500,50')
  })

  it('writes nothing without an end', () => {
    expect(moneyRangeText(undefined, '', format, words)).toBeNull()
  })
})

describe('dateRangeText', () => {
  it('shows the year of the first date only when it differs from the second', () => {
    expect(dateRangeText('2026-11-01', '2026-11-30', words)).toBe('01/11 a 30/11/2026')
    expect(dateRangeText('2025-12-15', '2026-01-10', words)).toBe('15/12/2025 a 10/01/2026')
  })

  it('writes the whole date when only one end is set', () => {
    expect(dateRangeText('2026-11-01', undefined, words)).toBe('a partir de 01/11/2026')
    expect(dateRangeText('', '2026-11-30', words)).toBe('até 30/11/2026')
  })

  it('writes nothing without an end', () => {
    expect(dateRangeText(undefined, undefined, words)).toBeNull()
  })
})
