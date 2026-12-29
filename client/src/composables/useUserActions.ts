import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useUsersAdminStore } from '@/stores/usersAdmin'
import type { UserView } from '@/types'

export function useUserActions(onChanged: () => Promise<void> | void) {
  const { t } = useI18n()
  const store = useUsersAdminStore()
  const { confirm } = useConfirmDialog()
  const { showSuccess } = useNotification()
  const pageErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(pageErrors)
  const approveErrors = useServerErrors()

  const approveTarget = ref<UserView | null>(null)

  async function apply(action: () => Promise<void>, toast: string, user: UserView) {
    if (await answer(action, { errors: pageErrors })) {
      showSuccess(`users.toast.${toast}`, `users.toast.${toast}-detail`, true, { name: user.name })
      await changed()
    }
  }

  async function changed() {
    if (stillMounted()) {
      await onChanged()
    }
  }

  function openApprove(user: UserView) {
    pageErrors.clear()
    approveErrors.clear()
    approveTarget.value = user
    if (store.roles.length === 0) {
      return approveErrors.run(store.findRoles)
    }
  }

  function closeApprove() {
    approveTarget.value = null
  }

  async function approve(user: UserView, roles: string[]) {
    const isOpen = () => approveTarget.value?.id === user.id
    const request = { errors: approveErrors, isOpen, about: user.name }
    if (await answer(() => store.approve(user, roles), request)) {
      if (isOpen()) {
        closeApprove()
      }
      showSuccess('users.toast.approved', 'users.toast.approved-detail', true, { name: user.name })
      await changed()
    }
  }

  async function block(user: UserView) {
    const confirmed = await confirm({
      destructive: true,
      title: t('users.block.title', { name: user.name }),
      description: t('users.block.description'),
      confirmLabel: t('users.block.action'),
    })
    if (confirmed) {
      await apply(() => store.block(user.id), 'blocked', user)
    }
  }

  async function unblock(user: UserView) {
    const confirmed = await confirm({
      title: t('users.unblock.title', { name: user.name }),
      description: t('users.unblock.description'),
      confirmLabel: t('users.unblock.action'),
    })
    if (confirmed) {
      await apply(() => store.unblock(user.id), 'unblocked', user)
    }
  }

  async function resetTotp(user: UserView) {
    const confirmed = await confirm({
      destructive: true,
      title: t('users.totp-reset.title', { name: user.name }),
      description: t('users.totp-reset.description'),
      confirmLabel: t('users.totp-reset.action'),
    })
    if (confirmed) {
      await apply(() => store.resetTotp(user.id), 'totp-reset', user)
    }
  }

  return {
    messages: pageErrors.messages,
    approveMessages: approveErrors.messages,
    approveTarget,
    openApprove,
    closeApprove,
    approve,
    block,
    unblock,
    resetTotp,
  }
}
