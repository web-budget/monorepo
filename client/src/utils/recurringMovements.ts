import type { RecurringMovementView } from '@/types'

export interface InstallmentProgress {
  current: number
  total: number
  percentage: number
}

// The server leaves null fields out, so a missing deadline arrives as undefined, not as null.
export function installmentProgress(
  recurringMovement: Pick<RecurringMovementView, 'installments' | 'launchedInstallments'>,
): InstallmentProgress | null {
  const { installments, launchedInstallments } = recurringMovement
  if (installments == null) {
    return null
  }
  const current = launchedInstallments ?? 0
  return { current, total: installments, percentage: Math.min(100, (current / installments) * 100) }
}

export function displayedValue(
  recurringMovement: Pick<RecurringMovementView, 'valueKind' | 'value' | 'suggestedValue'>,
): number {
  return recurringMovement.valueKind === 'VARIABLE'
    ? recurringMovement.suggestedValue
    : recurringMovement.value
}

export function toneOf(
  recurringMovement: Pick<RecurringMovementView, 'type'>,
): 'income' | 'expense' {
  return recurringMovement.type === 'INCOME' ? 'income' : 'expense'
}

export function monthAndYear(isoDate: string): string {
  return `${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`
}

export function isLaunchedIn(
  recurringMovement: Pick<RecurringMovementView, 'launchedInPeriod'>,
): boolean {
  return recurringMovement.launchedInPeriod != null
}

export const MAX_EXTRA_LAUNCHES = 12

export function maxExtraLaunches(
  recurringMovement: Pick<RecurringMovementView, 'installments' | 'nextInstallment'>,
): number {
  const { installments, nextInstallment } = recurringMovement
  if (installments == null) {
    return MAX_EXTRA_LAUNCHES
  }
  return nextInstallment == null
    ? 0
    : Math.min(MAX_EXTRA_LAUNCHES, installments - nextInstallment + 1)
}

export function extraLaunchInstallments(
  recurringMovement: Pick<RecurringMovementView, 'nextInstallment'>,
  quantity: number,
): number[] {
  const first = recurringMovement.nextInstallment ?? 1
  return Array.from({ length: quantity }, (_, index) => first + index)
}
