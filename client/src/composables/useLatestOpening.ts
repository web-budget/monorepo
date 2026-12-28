import { markHandled } from '@/utils/handledErrors'

export function useLatestOpening() {
  let current = 0

  function discard() {
    current++
  }

  async function open<T>(fetch: () => Promise<T>, apply: (value: T) => void): Promise<void> {
    const opening = ++current
    let value: T
    try {
      value = await fetch()
    } catch (error) {
      if (opening === current) {
        throw error
      }
      markHandled(error)
      return
    }
    if (opening === current) {
      apply(value)
    }
  }

  return { open, discard }
}
