import { describe, expect, it } from 'vitest'
import { positivePart, shareOf } from '@/utils/share'

describe('positivePart', () => {
  it.each([
    [40, 40],
    [0, 0],
    [-40, 0],
  ])('counts %i as %i', (value, part) => {
    expect(positivePart(value)).toBe(part)
  })
})

describe('shareOf', () => {
  it('gives the part of the total', () => {
    expect(shareOf(25, 100)).toBe(0.25)
  })

  it('never goes below zero', () => {
    expect(shareOf(-40, 100)).toBe(0)
  })

  it.each([0, -100])('is zero when the total is %i', (total) => {
    expect(shareOf(40, total)).toBe(0)
  })
})
