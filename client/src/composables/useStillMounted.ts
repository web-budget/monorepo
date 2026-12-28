import { onScopeDispose } from 'vue'

export function useStillMounted() {
  let mounted = true
  onScopeDispose(() => {
    mounted = false
  })
  return () => mounted
}
