import { useMediaQuery } from '@vueuse/core'

export function useCompact() {
  return useMediaQuery('(max-width: 767px)')
}
