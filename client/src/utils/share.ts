export function positivePart(value: number): number {
  return Math.max(0, value)
}

export function shareOf(value: number, total: number): number {
  return total > 0 ? positivePart(value) / total : 0
}
