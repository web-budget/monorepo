import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  blankToNull,
  dateTextSchema,
  optionalNumberSchema,
  optionId,
  selectedOptionSchema,
} from '@/schemas/fields'
import { installZodErrorMap } from '@/schemas/zodErrorMap'

describe('dateTextSchema', () => {
  beforeAll(() => {
    installZodErrorMap()
  })

  it.each(['', '2026-09-22', '2028-02-29'])('accepts %j', (input) => {
    expect(dateTextSchema.safeParse(input).success).toBe(true)
  })

  it.each(['31022026', '22/09/2026', '2026-02-31', 'abc'])(
    'rejects %j as an invalid date',
    (input) => {
      const result = dateTextSchema.safeParse(input)

      expect(result.error?.issues.map((issue) => issue.message)).toEqual(['Data inválida.'])
    },
  )

  it('asks for the date, not for a valid one, when a required field is empty', () => {
    const result = dateTextSchema.min(1).safeParse('')

    expect(result.error?.issues.map((issue) => issue.message)).toEqual(['Campo obrigatório'])
  })

  it('lets an optional field be left out', () => {
    expect(dateTextSchema.nullish().safeParse(undefined).success).toBe(true)
    expect(dateTextSchema.nullish().safeParse(null).success).toBe(true)
  })
})

describe('optionalNumberSchema', () => {
  const schema = optionalNumberSchema()

  it.each([
    ['', null],
    [null, null],
    [undefined, null],
    ['12.5', 12.5],
    [7, 7],
  ])('turns %j into %j', (input, expected) => {
    expect(schema.parse(input)).toBe(expected)
  })

  it('applies the given number rules', () => {
    const limited = optionalNumberSchema(z.number().int().min(1).max(30))

    expect(limited.safeParse('31').success).toBe(false)
    expect(limited.safeParse('1.5').success).toBe(false)
    expect(limited.safeParse('15').success).toBe(true)
  })

  it('rejects text that is not a number', () => {
    expect(schema.safeParse('abc').success).toBe(false)
  })
})

describe('selectedOptionSchema', () => {
  it('accepts an option, null and nothing', () => {
    expect(selectedOptionSchema.safeParse({ id: '1', label: 'One' }).success).toBe(true)
    expect(selectedOptionSchema.safeParse(null).success).toBe(true)
    expect(selectedOptionSchema.safeParse(undefined).success).toBe(true)
  })
})

describe('blankToNull', () => {
  it.each([
    [undefined, null],
    [null, null],
    ['', null],
    ['   ', null],
    ['text', 'text'],
  ])('turns %j into %j', (input, expected) => {
    expect(blankToNull(input)).toBe(expected)
  })
})

describe('optionId', () => {
  it('returns the id of the option or null', () => {
    expect(optionId({ id: '1', label: 'One' })).toBe('1')
    expect(optionId(null)).toBeNull()
    expect(optionId(undefined)).toBeNull()
  })
})
