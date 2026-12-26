import { ApiError } from '@/api/client'
import type {
  BatchPaymentForm,
  BatchPaymentLineForm,
  BatchPaymentRefusal,
  MovementListView,
  MovementType,
  PaymentForm,
} from '@/types'
import { fromCents, toCents } from '@/utils/money'
import {
  amountForDiscount,
  discountForAmount,
  movementValueForPayment,
} from '@/utils/paymentAmounts'

export type BatchMovement = Pick<
  MovementListView,
  'id' | 'name' | 'type' | 'value' | 'estimated' | 'dueDate' | 'financialPeriod'
>

export interface BatchLine {
  movement: BatchMovement
  discount: number | null
  amountToPay: number | null
}

export type BatchLineIssue = 'required' | 'above-value' | 'discount-too-high'

export type SelectionKind = MovementType | 'MIXED'

export type NotPickableReason = 'paid' | 'invoice-payment'

const BATCH_PAYMENT_REFUSED = 'batch-payment-refused'

const BATCH_REFUSAL_CODES = [
  'movement-already-paid',
  'invoice-payment-not-batchable',
  'no-open-invoice',
  'invalid-discount',
  'financial-period-not-open',
  'movement-not-estimated',
] as const

export function refusalsOf(error: unknown): BatchPaymentRefusal[] | null {
  if (!(error instanceof ApiError) || error.error !== BATCH_PAYMENT_REFUSED) {
    return null
  }
  return (error.parameters?.lines ?? []) as BatchPaymentRefusal[]
}

export function refusalKey(code: string): string {
  const known = BATCH_REFUSAL_CODES.find((candidate) => candidate === code)
  return `movement.batch.refusal.${known ?? 'unknown'}`
}

export function notPickableReason(
  movement: Pick<MovementListView, 'status' | 'invoicePayment'>,
): NotPickableReason | null {
  if (movement.status === 'PAID') {
    return 'paid'
  }
  return movement.invoicePayment ? 'invoice-payment' : null
}

export function selectionKind(movements: Pick<MovementListView, 'type'>[]): SelectionKind | null {
  const types = new Set(movements.map((movement) => movement.type))
  if (types.size === 0) {
    return null
  }
  return types.size > 1 ? 'MIXED' : (movements[0]!.type as MovementType)
}

export function selectionTotal(movements: Pick<MovementListView, 'value'>[]): number {
  return fromCents(movements.reduce((total, movement) => total + toCents(movement.value), 0))
}

export function startLine(movement: BatchMovement): BatchLine {
  return { movement, discount: 0, amountToPay: movement.value }
}

export function withAmount(line: BatchLine, amountToPay: number | null): BatchLine {
  if (line.movement.estimated) {
    return { ...line, amountToPay }
  }
  const valueCents = toCents(line.movement.value)
  const amountCents = amountToPay === null ? valueCents : toCents(amountToPay)
  return { ...line, amountToPay, discount: fromCents(discountForAmount(valueCents, amountCents)) }
}

export function withDiscount(line: BatchLine, discount: number | null): BatchLine {
  if (line.movement.estimated) {
    return { ...line, discount }
  }
  const valueCents = toCents(line.movement.value)
  return {
    ...line,
    discount,
    amountToPay: fromCents(amountForDiscount(valueCents, toCents(discount ?? 0))),
  }
}

export function lineIssue(line: BatchLine): BatchLineIssue | null {
  const valueCents = toCents(line.movement.value)
  if (line.amountToPay === null) {
    return 'required'
  }
  if (line.movement.estimated) {
    return toCents(line.amountToPay) === 0 ? 'required' : null
  }
  if (toCents(line.amountToPay) > valueCents) {
    return 'above-value'
  }
  return toCents(line.discount ?? 0) >= valueCents ? 'discount-too-high' : null
}

export function firstIssue(lines: BatchLine[]): BatchLineIssue | null {
  for (const line of lines) {
    const issue = lineIssue(line)
    if (issue) {
      return issue
    }
  }
  return null
}

function sumCents(lines: BatchLine[], cents: (line: BatchLine) => number): number {
  return lines.reduce((total, line) => total + cents(line), 0)
}

export function batchTotals(lines: BatchLine[]) {
  const estimated = lines.filter((line) => line.movement.estimated)
  const known = lines.filter((line) => !line.movement.estimated)
  const amountCents = (line: BatchLine) => toCents(line.amountToPay ?? 0)
  const discountCents = (line: BatchLine) => toCents(line.discount ?? 0)
  const valueCents = (line: BatchLine) => toCents(line.movement.value)
  const knownValue = sumCents(known, valueCents)
  const estimatedPaid = sumCents(estimated, amountCents)
  return {
    value: fromCents(sumCents(lines, valueCents)),
    movements: fromCents(knownValue + estimatedPaid + sumCents(estimated, discountCents)),
    discount: fromCents(sumCents(lines, discountCents)),
    paid: fromCents(Math.max(0, knownValue - sumCents(known, discountCents)) + estimatedPaid),
  }
}

export function distinctPeriods(lines: BatchLine[]): { id: string; name: string }[] {
  const seen = new Map<string, { id: string; name: string }>()
  for (const { movement } of lines) {
    seen.set(movement.financialPeriod.id, movement.financialPeriod)
  }
  return [...seen.values()]
}

export function joinWords(words: string[], conjunction: string): string {
  if (words.length < 2) {
    return words.join('')
  }
  return `${words.slice(0, -1).join(', ')} ${conjunction} ${words[words.length - 1]}`
}

export function monthOf(periodName: string): string {
  return periodName.replace(/ de .*$/, '')
}

function toBatchPaymentLine({ movement, amountToPay, discount }: BatchLine): BatchPaymentLineForm {
  const line = { id: movement.id, discount: discount ?? 0 }
  return movement.estimated
    ? { ...line, value: movementValueForPayment(amountToPay ?? 0, discount) }
    : line
}

export function toBatchPaymentForm(
  payment: Pick<PaymentForm, 'wallet' | 'card' | 'paidOn'>,
  lines: BatchLine[],
): BatchPaymentForm {
  return {
    ...payment,
    movements: lines.map(toBatchPaymentLine),
  }
}
