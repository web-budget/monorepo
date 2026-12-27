<script setup lang="ts">
import { defineAsyncComponent, defineComponent, ref, shallowRef, watch } from 'vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SessionLoading from '@/components/common/SessionLoading.vue'
import { Toaster } from '@/components/ui/sonner'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { useInactivityLogout } from '@/composables/useInactivityLogout'
import { useNotification } from '@/composables/useNotification'
import { useAuthStore } from '@/stores/auth'

useInactivityLogout()
const auth = useAuthStore()
const accountDialog = useAccountDialog()
const accountRequested = ref(false)
const UnavailableDialog = defineComponent({})

function lazyAccountDialog() {
  return defineAsyncComponent(() =>
    import('@/components/account/AccountDialog.vue').catch(() => {
      accountRequested.value = false
      accountDialog.close()
      AccountDialog.value = lazyAccountDialog()
      useNotification().showError(
        'error.connection-failure.title',
        'error.connection-failure.details',
      )
      return { default: UnavailableDialog }
    }),
  )
}

const AccountDialog = shallowRef(lazyAccountDialog())

watch(
  accountDialog.open,
  (open) => {
    if (open) {
      accountRequested.value = true
    }
  },
  { immediate: true },
)

watch(
  () => auth.session,
  (session) => {
    if (!session) {
      accountDialog.close()
    }
  },
)
</script>

<template>
  <RouterView />
  <SessionLoading v-if="auth.restoringSession" />
  <Toaster position="top-center" />
  <ConfirmDialog />
  <component :is="AccountDialog" v-if="accountRequested" />
</template>
