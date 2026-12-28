import { computed } from 'vue'

export function useLastPresent<T>(source: () => T | null) {
  return computed<T | null>((previous) => source() ?? previous ?? null)
}
