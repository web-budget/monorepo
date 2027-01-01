const MAXIMUM_DIGITS = 13
const CENTS_PER_UNIT = 100

export function toCents(value: number) {
  return Math.round(value * CENTS_PER_UNIT)
}

export function fromCents(cents: number) {
  return cents / CENTS_PER_UNIT
}

export function parseMoneyInput(text: string, displayed: string): number | null {
  const digits = text.replace(/\D/g, '').slice(0, MAXIMUM_DIGITS)
  if (digits === '') {
    return null
  }
  const amount = Number(digits) / CENTS_PER_UNIT
  return amount === 0 && text.length < displayed.length ? null : amount
}

export function formatBalance(format: (value: number, key: string) => string, value: number) {
  const unsigned = format(Math.abs(value), 'currency')
  return toCents(value) < 0 ? `−${unsigned}` : unsigned
}

export function formatBare(format: (value: number, key: string) => string, value: number) {
  return format(value, 'currency').replace(/^R\$\s*/, '')
}

export function amountOf(text: string | undefined): number | undefined {
  const amount = Number(text)
  return text && Number.isFinite(amount) ? amount : undefined
}
