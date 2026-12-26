export type StatusCounts<S extends string> = Partial<Record<S, number>>

export function toStatusCounts<S extends string>(counts: Record<string, number>): StatusCounts<S> {
  return Object.fromEntries(
    Object.entries(counts).map(([key, total]) => [
      key === 'total' ? 'ALL' : key.toUpperCase(),
      total,
    ]),
  ) as StatusCounts<S>
}

export async function totalCountOf(
  counts: Promise<StatusCounts<'ALL'> | null>,
): Promise<number | null> {
  return (await counts)?.ALL ?? null
}
