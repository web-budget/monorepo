const DIGITS_ONLY = /^(\d{2})(\d{2})(\d{4})$/
const SLASHED = /^(\d{2})\/(\d{2})\/(\d{4})$/
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function parseTypedDate(text: string): Date | null {
  const trimmed = text.trim()
  const match = DIGITS_ONLY.exec(trimmed) ?? SLASHED.exec(trimmed)
  if (!match) return null

  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  const readsBackUnchanged =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  return readsBackUnchanged ? date : null
}

export function formatTypedDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = String(date.getFullYear()).padStart(4, '0')
  return `${day}/${month}/${year}`
}

export function isoToTypedDate(isoDate: string): string {
  const match = ISO_DATE.exec(isoDate)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : ''
}
