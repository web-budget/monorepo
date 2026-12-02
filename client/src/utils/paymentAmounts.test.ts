import { describe, expect, it } from 'vitest'
import { amountForDiscount, discountForAmount } from '@/utils/paymentAmounts'

describe('paymentAmounts', () => {
  it('derives the discount from the amount paid', () => {
    expect(discountForAmount(10000, 9000)).toBe(1000)
    expect(discountForAmount(10000, 10000)).toBe(0)
  })

  it('never lets the discount go negative when the amount exceeds the value', () => {
    expect(discountForAmount(10000, 12000)).toBe(0)
  })

  it('derives the amount paid from the discount', () => {
    expect(amountForDiscount(10000, 1500)).toBe(8500)
    expect(amountForDiscount(10000, 0)).toBe(10000)
  })

  it('never lets the amount go negative when the discount exceeds the value', () => {
    expect(amountForDiscount(10000, 12000)).toBe(0)
  })
})
