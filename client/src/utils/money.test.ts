import { describe, expect, it } from 'vitest'
import { formatBalance, formatBare, fromCents, parseMoneyInput, toCents } from '@/utils/money'

describe('parseMoneyInput', () => {
  it.each([
    ['1234567', '', 12345.67],
    ['R$ 12.345,678', 'R$ 12.345,67', 123456.78],
    ['R$ 0,05', 'R$ 0,00', 0.05],
    ['R$ 0,00', '', 0],
    ['R$ 0,00', 'R$ 0,00', 0],
    ['abc', '', null],
    ['', 'R$ 1,00', null],
  ])('reads %j shown as %j as %j', (text, displayed, expected) => {
    expect(parseMoneyInput(text, displayed)).toBe(expected)
  })

  it('clears the field when deleting down to zero', () => {
    expect(parseMoneyInput('R$ 0,0', 'R$ 0,01')).toBeNull()
  })

  it('ignores digits beyond the limit', () => {
    expect(parseMoneyInput('12345678901234', '')).toBe(12345678901.23)
  })
})

describe('formatBalance', () => {
  const format = (value: number) => `R$ ${value.toFixed(2)}`

  it('signs only a negative balance, with the minus sign', () => {
    expect(formatBalance(format, 312.08)).toBe('R$ 312.08')
    expect(formatBalance(format, 0)).toBe('R$ 0.00')
    expect(formatBalance(format, -312.08)).toBe('−R$ 312.08')
  })

  it('treats what is left of a sum that cancels out as zero', () => {
    expect(formatBalance(format, 0.3 - 0.1 - 0.2)).toBe('R$ 0.00')
  })
})

describe('formatBare', () => {
  const format = (value: number, key: string) => `R$ ${value.toFixed(2)} ${key}`

  it('drops the currency prefix and keeps the rest', () => {
    expect(formatBare(format, 12.5)).toBe('12.50 currency')
  })

  it('leaves a value without the prefix as it is', () => {
    expect(formatBare((value) => value.toFixed(2), 3)).toBe('3.00')
  })
})

describe('cents', () => {
  it('rounds a value to cents', () => {
    expect(toCents(0.1 + 0.2)).toBe(30)
  })

  it('turns cents back into a value', () => {
    expect(fromCents(750)).toBe(7.5)
  })
})
