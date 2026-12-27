import { fromCents, toCents } from '@/utils/money'

export function movementValueForPayment(amount: number, discount: number | null): number {
  return fromCents(toCents(amount) + toCents(discount ?? 0))
}

export function discountForAmount(valueCents: number, amountCents: number): number {
  return Math.max(0, valueCents - amountCents)
}

export function amountForDiscount(valueCents: number, discountCents: number): number {
  return Math.max(0, valueCents - discountCents)
}
