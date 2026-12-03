import { onMounted, ref } from 'vue'
import { authApi } from '@/api/auth'

export function useAuthConfig() {
  const googleAuthEnabled = ref(false)
  const demoModeEnabled = ref(false)

  onMounted(async () => {
    try {
      const config = await authApi.fetchConfig()
      googleAuthEnabled.value = config.googleAuthEnabled
      demoModeEnabled.value = config.demoModeEnabled
    } catch {
      googleAuthEnabled.value = false
      demoModeEnabled.value = false
    }
  })

  return { googleAuthEnabled, demoModeEnabled }
}
