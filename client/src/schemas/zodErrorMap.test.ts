import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { installZodErrorMap } from '@/schemas/zodErrorMap'

function firstMessage(schema: z.ZodType, value: unknown): string | undefined {
  const result = schema.safeParse(value)
  return result.success ? undefined : result.error.issues[0]?.message
}

describe('zodErrorMap', () => {
  beforeAll(() => {
    installZodErrorMap()
  })

  it('asks for a missing value', () => {
    expect(firstMessage(z.string(), undefined)).toBe('Campo obrigatório')
  })

  it('rejects a value of the wrong type', () => {
    expect(firstMessage(z.string(), 5)).toBe('Valor inválido')
  })

  it('treats an empty required string as missing', () => {
    expect(firstMessage(z.string().min(1), '')).toBe('Campo obrigatório')
  })

  it('treats an empty required list as missing', () => {
    expect(firstMessage(z.array(z.string()).min(1), [])).toBe('Campo obrigatório')
  })

  it('reports a string that is too short', () => {
    expect(firstMessage(z.string().min(3), 'ab')).toBe('Informe ao menos 3 caracteres')
  })

  it('reports a string that is too long', () => {
    expect(firstMessage(z.string().max(2), 'abc')).toBe('Informe no máximo 2 caracteres')
  })

  it('reports a number below the minimum', () => {
    expect(firstMessage(z.number().min(5), 1)).toBe('O valor mínimo é 5')
  })

  it('asks for more than an exclusive minimum', () => {
    expect(firstMessage(z.number().positive(), 0)).toBe('Informe um valor maior que 0')
  })

  it('reports a number above the maximum', () => {
    expect(firstMessage(z.number().max(5), 9)).toBe('O valor máximo é 5')
  })

  it('reports an invalid email', () => {
    expect(firstMessage(z.string().email(), 'nope')).toBe('Informe um e-mail válido')
  })

  it('reports an invalid date', () => {
    expect(firstMessage(z.iso.date(), '2026-02-31')).toBe('Data inválida.')
  })

  it('reports any other invalid string format', () => {
    expect(firstMessage(z.string().url(), 'nope')).toBe('Valor inválido')
  })

  it('translates a custom issue by its i18n key', () => {
    const schema = z.string().refine(() => false, { params: { i18n: 'email' } })

    expect(firstMessage(schema, 'x')).toBe('Informe um e-mail válido')
  })

  it('fills the message of a custom issue with its params', () => {
    const schema = z.string().refine(() => false, {
      params: { i18n: 'installments-below-first', first: 5 },
    })

    expect(firstMessage(schema, 'x')).toBe(
      'O número de parcelas não pode ser menor que a parcela atual do cadastro, que é 5.',
    )
  })

  it('keeps the default message for a custom issue without an i18n key', () => {
    expect(
      firstMessage(
        z.string().refine(() => false),
        'x',
      ),
    ).toBe('Invalid input')
  })

  it('keeps the default message for issues it does not know', () => {
    expect(firstMessage(z.enum(['a']), 'b')).toContain('Invalid input: expected "a"')
  })
})
