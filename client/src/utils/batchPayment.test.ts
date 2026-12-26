import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import {
  batchTotals,
  distinctPeriods,
  firstIssue,
  joinWords,
  lineIssue,
  monthOf,
  notPickableReason,
  refusalKey,
  refusalsOf,
  selectionKind,
  selectionTotal,
  startLine,
  toBatchPaymentForm,
  withAmount,
  withDiscount,
} from '@/utils/batchPayment'
import type { BatchMovement } from '@/utils/batchPayment'

function movement(overrides: Partial<BatchMovement> = {}): BatchMovement {
  return {
    id: 'm-1',
    name: 'Conta de água',
    type: 'EXPENSE',
    value: 100,
    estimated: false,
    dueDate: '2026-11-10',
    financialPeriod: { id: 'p-11', name: 'Novembro de 2026', status: 'OPEN', expired: false },
    ...overrides,
  }
}

describe('batchPayment utils', () => {
  it('reads the refusals only from the batch-payment-refused error', () => {
    const lines = [{ id: 'm-1', error: 'movement-already-paid' }]
    const refused = new ApiError(
      { error: 'batch-payment-refused', parameters: { lines } } as never,
      422,
    )
    expect(refusalsOf(refused)).toEqual(lines)
    expect(refusalsOf(new ApiError({ error: 'batch-payment-refused' } as never, 422))).toEqual([])
    expect(refusalsOf(new ApiError({ error: 'other' } as never, 422))).toBeNull()
    expect(refusalsOf(new Error('boom'))).toBeNull()
  })

  it('keeps the known refusal codes and falls back to the generic text', () => {
    expect(refusalKey('movement-already-paid')).toBe('movement.batch.refusal.movement-already-paid')
    expect(refusalKey('movement-not-estimated')).toBe(
      'movement.batch.refusal.movement-not-estimated',
    )
    expect(refusalKey('inactive-wallet')).toBe('movement.batch.refusal.unknown')
  })

  it('explains why a movement cannot be picked', () => {
    expect(notPickableReason({ status: 'PAID', invoicePayment: false })).toBe('paid')
    expect(notPickableReason({ status: 'OPEN', invoicePayment: true })).toBe('invoice-payment')
    expect(notPickableReason({ status: 'OPEN' })).toBeNull()
  })

  it('classifies the selection by its types', () => {
    expect(selectionKind([])).toBeNull()
    expect(selectionKind([{ type: 'EXPENSE' }, { type: 'EXPENSE' }])).toBe('EXPENSE')
    expect(selectionKind([{ type: 'INCOME' }])).toBe('INCOME')
    expect(selectionKind([{ type: 'INCOME' }, { type: 'EXPENSE' }])).toBe('MIXED')
  })

  it('sums the selection without float drift', () => {
    expect(selectionTotal([{ value: 0.1 }, { value: 0.2 }])).toBe(0.3)
  })

  it('starts a line paying the whole value without discount', () => {
    expect(startLine(movement())).toEqual({ movement: movement(), discount: 0, amountToPay: 100 })
  })

  it('derives the discount from the amount and the amount from the discount', () => {
    const line = startLine(movement())
    expect(withAmount(line, 90)).toMatchObject({ amountToPay: 90, discount: 10 })
    expect(withAmount(line, null)).toMatchObject({ amountToPay: null, discount: 0 })
    expect(withAmount(line, 150)).toMatchObject({ amountToPay: 150, discount: 0 })
    expect(withDiscount(line, 25)).toMatchObject({ amountToPay: 75, discount: 25 })
    expect(withDiscount(line, null)).toMatchObject({ amountToPay: 100, discount: null })
  })

  it('flags the line problems in order', () => {
    const line = startLine(movement())
    expect(lineIssue(line)).toBeNull()
    expect(lineIssue(withAmount(line, null))).toBe('required')
    expect(lineIssue(withAmount(line, 150))).toBe('above-value')
    expect(lineIssue(withAmount(line, 0))).toBe('discount-too-high')
    expect(lineIssue({ ...line, discount: null })).toBeNull()
  })

  it('finds the first line with a problem', () => {
    const good = startLine(movement())
    const bad = withAmount(startLine(movement({ id: 'm-2' })), 150)
    expect(firstIssue([good, good])).toBeNull()
    expect(firstIssue([good, bad])).toBe('above-value')
  })

  it('totals the value, the discounts and what is paid', () => {
    const lines = [
      withAmount(startLine(movement({ value: 100.1 })), 90.1),
      startLine(movement({ id: 'm-2', value: 50 })),
    ]
    expect(batchTotals(lines)).toEqual({
      value: 150.1,
      movements: 150.1,
      discount: 10,
      paid: 140.1,
    })
    expect(batchTotals([])).toEqual({
      value: 0,
      movements: 0,
      discount: 0,
      paid: 0,
    })
    expect(batchTotals([{ ...startLine(movement()), discount: null }])).toEqual({
      value: 100,
      movements: 100,
      discount: 0,
      paid: 100,
    })
  })

  it('lists the periods once, in order of appearance', () => {
    const december = {
      id: 'p-12',
      name: 'Dezembro de 2026',
      status: 'OPEN',
      expired: false,
    } as const
    const lines = [
      startLine(movement()),
      startLine(movement({ id: 'm-2', financialPeriod: december })),
      startLine(movement({ id: 'm-3' })),
    ]
    expect(distinctPeriods(lines).map((period) => period.id)).toEqual(['p-11', 'p-12'])
  })

  it('joins the words with commas and the conjunction before the last', () => {
    expect(joinWords([], 'e')).toBe('')
    expect(joinWords(['Novembro'], 'e')).toBe('Novembro')
    expect(joinWords(['Novembro', 'Dezembro'], 'e')).toBe('Novembro e Dezembro')
    expect(joinWords(['Outubro', 'Novembro', 'Dezembro'], 'e')).toBe('Outubro, Novembro e Dezembro')
  })

  it('takes the month out of the period name', () => {
    expect(monthOf('Novembro de 2026')).toBe('Novembro')
    expect(monthOf('Quinzena')).toBe('Quinzena')
  })

  it('builds the request with the common fields and one entry per line', () => {
    const lines = [
      withAmount(startLine(movement()), 90),
      { ...startLine(movement({ id: 'm-2' })), discount: null },
    ]
    expect(toBatchPaymentForm({ wallet: 'w-1', paidOn: '2026-11-20' }, lines)).toEqual({
      wallet: 'w-1',
      paidOn: '2026-11-20',
      movements: [
        { id: 'm-1', discount: 10 },
        { id: 'm-2', discount: 0 },
      ],
    })
  })

  it('keeps the amount and the discount of an estimated line independent', () => {
    const line = startLine(movement({ estimated: true }))
    expect(withAmount(line, 120)).toMatchObject({ amountToPay: 120, discount: 0 })
    expect(withAmount(line, 80)).toMatchObject({ amountToPay: 80, discount: 0 })
    expect(withDiscount(line, 5)).toMatchObject({ amountToPay: 100, discount: 5 })
  })

  it('only requires an amount on an estimated line', () => {
    const line = startLine(movement({ estimated: true }))
    expect(lineIssue(withAmount(line, 150))).toBeNull()
    expect(lineIssue(withDiscount(line, 500))).toBeNull()
    expect(lineIssue(withAmount(line, 0))).toBe('required')
    expect(lineIssue(withAmount(line, null))).toBe('required')
  })

  it('totals a mixed batch by the rule of each line', () => {
    const lines = [
      withDiscount(withAmount(startLine(movement({ estimated: true })), 95), 5),
      withAmount(startLine(movement({ id: 'm-2', value: 50 })), 40),
    ]
    expect(batchTotals(lines)).toEqual({ value: 150, movements: 150, discount: 15, paid: 135 })
    expect(batchTotals([withAmount(lines[0]!, null)])).toEqual({
      value: 100,
      movements: 5,
      discount: 5,
      paid: 0,
    })
    expect(batchTotals([{ ...lines[0]!, discount: null }])).toEqual({
      value: 100,
      movements: 95,
      discount: 0,
      paid: 95,
    })
  })

  it('sends the whole value only for the estimated lines', () => {
    const estimated = startLine(movement({ estimated: true }))
    const lines = [
      withDiscount(withAmount(estimated, 0.2), 0.1),
      { ...startLine(movement({ id: 'm-2', estimated: true })), discount: null },
      { ...estimated, amountToPay: null },
      startLine(movement({ id: 'm-3' })),
    ]
    expect(toBatchPaymentForm({ wallet: 'w-1' }, lines).movements).toEqual([
      { id: 'm-1', discount: 0.1, value: 0.3 },
      { id: 'm-2', discount: 0, value: 100 },
      { id: 'm-1', discount: 0, value: 0 },
      { id: 'm-3', discount: 0 },
    ])
  })
})
