import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { PROTECTED_ACCOUNT_EMAIL } from '@/utils/demoCredentials'

export function useDemoMode() {
  const auth = useAuthStore()

  const demoMode = computed(() => auth.session?.demoModeEnabled ?? false)

  function isProtectedAccount(email: string): boolean {
    return demoMode.value && email.toLowerCase() === PROTECTED_ACCOUNT_EMAIL
  }

  const ownAccountProtected = computed(
    () => auth.session !== null && isProtectedAccount(auth.session.email),
  )

  return { demoMode, isProtectedAccount, ownAccountProtected }
}
