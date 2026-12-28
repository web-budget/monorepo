<script setup lang="ts">
import { defineAsyncComponent, defineComponent, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SessionLoading from '@/components/common/SessionLoading.vue'
import { Toaster } from '@/components/ui/sonner'
import { ACCOUNT_TABS, useAccountDialog } from '@/composables/useAccountDialog'
import { useInactivityLogout } from '@/composables/useInactivityLogout'
import { useNotification } from '@/composables/useNotification'
import { createReloadLock } from '@/plugins/reloadLock'
import { useAuthStore } from '@/stores/auth'

useInactivityLogout()
const auth = useAuthStore()
const accountDialog = useAccountDialog()
const accountRequested = ref(false)
const UnavailableDialog = defineComponent({})
const accountReload = createReloadLock('webbudget.account-reload')
const NO_TAB = 'none'

function lazyAccountDialog() {
  return defineAsyncComponent(() =>
    import('@/components/account/AccountDialog.vue').then(
      (loaded) => {
        accountReload.release()
        return loaded
      },
      () => {
        const stillWanted = accountDialog.open.value
        accountRequested.value = false
        accountDialog.close()
        AccountDialog.value = lazyAccountDialog()
        if (stillWanted && accountReload.acquire(accountDialog.tab.value ?? NO_TAB)) {
          window.location.reload()
        } else {
          useNotification().showError(
            'error.connection-failure.title',
            'error.connection-failure.details',
          )
        }
        return { default: UnavailableDialog }
      },
    ),
  )
}

const AccountDialog = shallowRef(lazyAccountDialog())

function reopenAccountDialog() {
  const pending = accountReload.takePending()
  if (pending !== null && auth.session) {
    accountDialog.show(ACCOUNT_TABS.find((tab) => tab === pending) ?? null)
  }
}

useRouter()
  .isReady()
  .then(reopenAccountDialog, () => undefined)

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
