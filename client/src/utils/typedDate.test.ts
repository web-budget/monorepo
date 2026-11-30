import { describe, expect, it } from 'vitest'
import { formatTypedDate, isoToTypedDate, parseTypedDate } from '@/utils/typedDate'

describe('parseTypedDate', () => {
  it.each([
    ['22092026', new Date(2026, 8, 22)],
    ['22/09/2026', new Date(2026, 8, 22)],
    ['  01012026  ', new Date(2026, 0, 1)],
    ['29022028', new Date(2028, 1, 29)],
  ])('reads %j as a date', (text, expected) => {
    expect(parseTypedDate(text)).toEqual(expected)
  })

  it.each(['31022026', '29/02/2026', '00012026', '32012026', '01132026'])(
    'refuses %j because the date does not exist',
    (text) => {
      expect(parseTypedDate(text)).toBeNull()
    },
  )

  it.each(['', '   ', 'abc', '2209202', '22-09-2026', '2026-09-22', '22/9/2026'])(
    'refuses %j because it is not a date',
    (text) => {
      expect(parseTypedDate(text)).toBeNull()
    },
  )
})

describe('formatTypedDate', () => {
  it('writes day, month and year with leading zeros', () => {
    expect(formatTypedDate(new Date(2026, 0, 5))).toBe('05/01/2026')
  })
})

describe('isoToTypedDate', () => {
  it('rewrites an ISO date as day, month and year', () => {
    expect(isoToTypedDate('2026-09-22')).toBe('22/09/2026')
  })

  it.each(['', 'abc', '22/09/2026'])('shows nothing for %j', (value) => {
    expect(isoToTypedDate(value)).toBe('')
  })
})
