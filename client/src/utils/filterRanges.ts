import { isoToTypedDate } from '@/utils/typedDate'

export interface RangeWords {
  between: string
  startingAt: string
  upTo: string
}

const YEAR_LENGTH = 4
const DAY_AND_MONTH_LENGTH = 5

function compose(first: string, last: string, words: RangeWords): string | null {
  if (first !== '' && last !== '') {
    return `${first} ${words.between} ${last}`
  }
  if (first !== '') {
    return `${words.startingAt} ${first}`
  }
  if (last !== '') {
    return `${words.upTo} ${last}`
  }
  return null
}

export function moneyRangeText(
  minimum: string | undefined,
  maximum: string | undefined,
  format: (amount: number) => string,
  words: RangeWords,
): string | null {
  const show = (text: string | undefined) => (text ? format(Number(text)) : '')
  return compose(show(minimum), show(maximum), words)
}

export function dateRangeText(
  from: string | undefined,
  to: string | undefined,
  words: RangeWords,
): string | null {
  const first = isoToTypedDate(from ?? '')
  const last = isoToTypedDate(to ?? '')
  const sameYear = last !== '' && first.slice(-YEAR_LENGTH) === last.slice(-YEAR_LENGTH)
  const shortFirst = sameYear ? first.slice(0, DAY_AND_MONTH_LENGTH) : first
  return compose(shortFirst, last, words)
}
