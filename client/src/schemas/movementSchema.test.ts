import { describe, expect, it } from 'vitest'
import {
  createPaymentSchema,
  movementFormDefaults,
  movementSchema,
  toMovementCreateForm,
  toMovementFormValues,
  toMovementUpdateForm,
  toPaymentForm,
  type MovementFormValues,
} from '@/schemas/movementSchema'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import type { MovementView } from '@/types'

const values: MovementFormValues = {
  type: 'EXPENSE',
  name: 'Água',
  value: 96.12,
  dueDate: '',
  financialPeriod: 'p-1',
  costCenter: 'cc-1',
  classification: 'cl-1',
  description: ' ',
  paid: false,
  via: 'WALLET',
  paidOn: null,
  wallet: null,
  amountToPay: 96.12,
  discount: null,
}

describe('movementSchema', () => {
  it('defaults to an unpaid expense paid today', () => {
    expect(movementFormDefaults()).toMatchObject({ type: 'EXPENSE', paid: false })
  })

  it('accepts an unpaid movement without payment data', () => {
    expect(movementSchema.safeParse(values).success).toBe(true)
  })

  it('asks for the date and the wallet of a paid movement', () => {
    const result = movementSchema.safeParse({ ...values, paid: true, paidOn: '', wallet: null })

    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(['paidOn', 'wallet'])
  })

  it('asks for the card of an expense paid on the card', () => {
    const result = movementSchema.safeParse({
      ...values,
      paid: true,
      paidOn: '2026-11-21',
      via: 'CARD',
      card: null,
    })

    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(['card'])
  })

  it('refuses a discount that reaches the value', () => {
    const result = movementSchema.safeParse({
      ...values,
      paid: true,
      paidOn: '2026-11-21',
      wallet: 'w-1',
      discount: 96.12,
    })

    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(['discount'])
  })

  it('refuses an amount to pay above the value, with the wording of the type', () => {
    installZodErrorMap()
    const paid = { ...values, paid: true, paidOn: '2026-11-21', wallet: 'w-1' }
    const messages = (candidate: MovementFormValues) =>
      movementSchema.safeParse(candidate).error?.issues.map((issue) => issue.message)

    expect(messages({ ...paid, amountToPay: 96.13 })).toEqual([
      'Valor maior que o do movimento. Para pagar mais, edite o movimento.',
    ])
    expect(messages({ ...paid, type: 'INCOME', amountToPay: 100 })).toEqual([
      'Valor maior que o do movimento. Para receber mais, edite o movimento.',
    ])
    expect(messages({ ...paid, amountToPay: 96.12 })).toBeUndefined()
  })

  it('asks for the amount to pay of a paid movement', () => {
    const paid = { ...values, paid: true, paidOn: '2026-11-21', wallet: 'w-1' }

    expect(
      movementSchema
        .safeParse({ ...paid, amountToPay: null })
        .error?.issues.map((issue) => issue.path),
    ).toEqual([['amountToPay']])
  })

  it('refuses a value that is not positive', () => {
    expect(movementSchema.safeParse({ ...values, value: 0 }).success).toBe(false)
  })
})

describe('createPaymentSchema', () => {
  const payment = { paidOn: '2026-11-21', via: 'WALLET' as const, wallet: 'w-1', discount: 0 }

  it('takes any positive amount for an estimated movement, but not zero', async () => {
    installZodErrorMap()
    const schema = createPaymentSchema(
      () => 100,
      () => false,
      () => true,
    )

    expect((await schema.parse({ ...payment, amountToPay: 120 })).errors).toEqual([])
    expect((await schema.parse({ ...payment, amountToPay: 0 })).errors).toEqual([
      expect.objectContaining({ path: 'amountToPay', errors: ['Campo obrigatório'] }),
    ])
  })

  it('is happy with an amount up to the movement value', async () => {
    const schema = createPaymentSchema(
      () => 100,
      () => false,
    )

    expect((await schema.parse({ ...payment, amountToPay: 100 })).errors).toEqual([])
    expect((await schema.parse({ ...payment, amountToPay: 92.5 })).errors).toEqual([])
  })

  it('refuses an amount above the movement value, with the wording of the way', async () => {
    installZodErrorMap()
    const expense = createPaymentSchema(
      () => 100,
      () => false,
    )
    const income = createPaymentSchema(
      () => 100,
      () => true,
    )

    expect((await expense.parse({ ...payment, amountToPay: 100.01 })).errors).toEqual([
      expect.objectContaining({
        path: 'amountToPay',
        errors: ['Valor maior que o do movimento. Para pagar mais, edite o movimento.'],
      }),
    ])
    expect((await income.parse({ ...payment, amountToPay: 120 })).errors).toEqual([
      expect.objectContaining({
        path: 'amountToPay',
        errors: ['Valor maior que o do movimento. Para receber mais, edite o movimento.'],
      }),
    ])
  })

  it('requires the amount', async () => {
    installZodErrorMap()
    const schema = createPaymentSchema(
      () => 100,
      () => false,
    )

    expect((await schema.parse({ ...payment, amountToPay: null })).errors).toEqual([
      expect.objectContaining({ path: 'amountToPay', errors: ['Campo obrigatório'] }),
    ])
  })
})

describe('movement form conversions', () => {
  it('builds the create form without payment and with blanks as null', () => {
    expect(toMovementCreateForm(values)).toEqual({
      name: 'Água',
      type: 'EXPENSE',
      value: 96.12,
      dueDate: null,
      financialPeriod: 'p-1',
      costCenter: 'cc-1',
      classification: 'cl-1',
      description: null,
      payment: null,
    })
  })

  it('builds the create form with the payment of a paid movement', () => {
    expect(
      toMovementCreateForm({
        ...values,
        paid: true,
        paidOn: '2026-11-21',
        wallet: 'w-1',
        discount: 5,
      }).payment,
    ).toEqual({ wallet: 'w-1', paidOn: '2026-11-21', discount: 5 })
  })

  it('keeps the missing wallet in the payment, since the schema rejects it before the conversion', () => {
    const paidWithoutWallet = { ...values, paid: true, paidOn: '2026-11-21', wallet: null }

    expect(
      movementSchema.safeParse(paidWithoutWallet).error?.issues.map((issue) => issue.path[0]),
    ).toEqual(['wallet'])
    expect(toMovementCreateForm(paidWithoutWallet).payment).toEqual({
      wallet: null,
      paidOn: '2026-11-21',
      discount: null,
    })
  })

  it('pays an income through the wallet whatever the form says about the way', () => {
    expect(
      toMovementCreateForm({
        ...values,
        type: 'INCOME',
        paid: true,
        paidOn: '2026-11-21',
        via: 'CARD',
        wallet: 'w-1',
        card: 'c-1',
      }).payment,
    ).toEqual({ wallet: 'w-1', paidOn: '2026-11-21', discount: null })
  })

  it('falls back to an empty date when a paid movement has none', () => {
    expect(
      toMovementCreateForm({ ...values, paid: true, wallet: 'w-1', paidOn: null }).payment,
    ).toEqual({ wallet: 'w-1', paidOn: '', discount: null })
  })

  it('builds the update form with the period and without type', () => {
    expect(toMovementUpdateForm({ ...values, dueDate: '2026-11-25' })).toEqual({
      name: 'Água',
      value: 96.12,
      dueDate: '2026-11-25',
      financialPeriod: 'p-1',
      costCenter: 'cc-1',
      classification: 'cl-1',
      description: null,
    })
  })

  it('builds the payment form', () => {
    expect(toPaymentForm({ paidOn: '2026-11-21', wallet: 'w-1', discount: null })).toEqual({
      wallet: 'w-1',
      paidOn: '2026-11-21',
      discount: null,
    })
  })

  it('builds the payment form of a card payment', () => {
    expect(
      toPaymentForm({
        paidOn: '2026-11-21',
        via: 'CARD',
        card: 'k-1',
        wallet: 'w-1',
        discount: null,
      }),
    ).toEqual({ card: 'k-1', paidOn: '2026-11-21', discount: null })
  })

  it('reads a movement back into form values', () => {
    const movement = {
      name: 'Salário',
      type: 'INCOME',
      value: 8400,
      dueDate: '2026-11-05',
      costCenter: { id: 'cc-1' },
      classification: { id: 'cl-2' },
      financialPeriod: { id: 'p-1' },
      description: null,
    } as MovementView

    expect(toMovementFormValues(movement)).toMatchObject({
      type: 'INCOME',
      costCenter: 'cc-1',
      classification: 'cl-2',
      financialPeriod: 'p-1',
      paid: false,
    })
    expect(toMovementFormValues({ ...movement, type: 'EXPENSE' }).type).toBe('EXPENSE')
  })
})
