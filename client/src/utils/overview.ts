import type { OverviewPeriod } from '@/types'
import { formatDayMonth, parseLocalDate } from '@/utils/localDate'

export interface FlowSlot {
  label: string
  revenues: number
  expenses: number
  recorded: boolean
  periodNames: string[]
  range: string
  empty: boolean
}

export type OverviewCut = number | 'all'

const FIRST_YEAR = 1900
const LAST_YEAR = 9999
const SPARSE_LABELS_AFTER = 18
const SPARSE_LABELS_STEP = 3

export function monthLabel(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short' })
    .format(parseLocalDate(date))
    .replace('.', '')
    .toLowerCase()
}

export function truncateLabel(text: string, limit: number): string {
  const size = Math.max(1, Math.floor(limit))
  if (text.length <= size) return text
  return `${text.slice(0, size - 1).trimEnd()}…`
}

export function hasMovement(period: OverviewPeriod): boolean {
  return period.revenues !== 0 || period.expenses !== 0
}

export function cutOf(value: string, currentYear: number): OverviewCut {
  if (value === 'all') return 'all'
  const year = Number(value)
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= LAST_YEAR ? year : currentYear
}

export function periodRange(startingAt: string, endingAt: string, locale: string): string {
  return `${formatDayMonth(parseLocalDate(startingAt), locale)} – ${formatDayMonth(parseLocalDate(endingAt), locale)}`
}

export function flowPeriods(periods: OverviewPeriod[], locale: string): FlowSlot[] {
  const sparse = periods.length > SPARSE_LABELS_AFTER
  const ordered = [...periods].sort((first, second) =>
    first.financialPeriod.startingAt.localeCompare(second.financialPeriod.startingAt),
  )
  return ordered.map((period, index) => {
    const named = !sparse || index % SPARSE_LABELS_STEP === 0
    const { startingAt, endingAt, name } = period.financialPeriod
    return {
      label: named ? name : '',
      revenues: period.revenues,
      expenses: period.expenses,
      recorded: period.recorded,
      periodNames: [name],
      range: periodRange(startingAt, endingAt, locale),
      empty: !hasMovement(period),
    }
  })
}

const AXIS_INTERVALS = 4
const NICE_STEPS = [1, 2, 2.5, 5, 10]

export function axisScale(largest: number): { step: number; max: number } {
  const raw = Math.max(largest, AXIS_INTERVALS) / AXIS_INTERVALS
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = NICE_STEPS.map((nice) => nice * magnitude).find((candidate) => candidate >= raw)!
  return { step, max: step * AXIS_INTERVALS }
}

export interface ResultScale {
  min: number
  max: number
}

const NEGATIVE_ROOM = 0.14

export function resultScale(results: number[]): ResultScale {
  const highest = Math.max(0, ...results)
  const lowest = Math.min(0, ...results)
  const span = highest - lowest || 1
  return {
    min: lowest < 0 ? lowest - span * NEGATIVE_ROOM : 0,
    max: highest > 0 ? highest : lowest < 0 ? 0 : 1,
  }
}

export function formatShare(share: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(share)
}

export function reserveShare(current: number, ideal: number): number {
  return ideal > 0 ? current / ideal : 1
}

export function reserveMeterWidth(share: number): number {
  return Math.min(100, Math.max(0, share * 100))
}

export function formatRate(rate: number | null, locale: string): string {
  if (rate === null) return '—'
  const text = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(rate))
  return rate < 0 ? `−${text}` : text
}
