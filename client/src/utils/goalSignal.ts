import { positivePart } from '@/utils/share'

export type GoalKind = 'income' | 'expense'

export type GoalSignal = 'ok' | 'warn' | 'over'

const NEAR_THE_LIMIT = 0.9

export function goalSignal(kind: GoalKind, realized: number, goal: number): GoalSignal {
  if (kind === 'income') {
    return realized >= goal ? 'ok' : 'warn'
  }
  if (realized > goal) {
    return 'over'
  }
  return realized >= goal * NEAR_THE_LIMIT ? 'warn' : 'ok'
}

export function goalPercentage(realized: number, goal: number): number {
  return positivePart((realized / goal) * 100)
}

export function meterWidth(realized: number, goal: number): number {
  return Math.min(100, goalPercentage(realized, goal))
}
