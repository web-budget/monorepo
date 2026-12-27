import { describe, expect, it } from 'vitest'
import { toStatusCounts, totalCountOf } from './statusCounts'

describe('toStatusCounts', () => {
  it('names each count after its status, and the total after all of them', () => {
    expect(toStatusCounts({ active: 4, inactive: 1, total: 5 })).toEqual({
      ACTIVE: 4,
      INACTIVE: 1,
      ALL: 5,
    })
  })
})

describe('totalCountOf', () => {
  it('reads how many there are in all', async () => {
    await expect(totalCountOf(Promise.resolve({ ALL: 7 }))).resolves.toBe(7)
  })

  it.each([
    ['could not be had', null],
    ['have no total', {}],
  ])('gives no number when the counts %s', async (_, counts) => {
    await expect(totalCountOf(Promise.resolve(counts))).resolves.toBeNull()
  })
})
