export function discountForAmount(valueCents: number, amountCents: number): number {
  return Math.max(0, valueCents - amountCents)
}

export function amountForDiscount(valueCents: number, discountCents: number): number {
  return Math.max(0, valueCents - discountCents)
}
