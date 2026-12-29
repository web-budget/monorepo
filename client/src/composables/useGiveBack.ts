import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useTransfersStore } from '@/stores/transfers'
import type { TransferView } from '@/types'

export function useGiveBack(reload: () => Promise<unknown> | unknown) {
  const router = useRouter()
  const store = useTransfersStore()
  const { balanceOf } = useActiveWallets()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)

  const target = ref<TransferView | null>(null)

  function open(transfer: TransferView) {
    errors.clear()
    lateErrors.clear()
    target.value = transfer
  }

  function close() {
    target.value = null
  }

  async function confirm(transfer: TransferView) {
    let createdId = ''
    const isOpen = () => target.value?.id === transfer.id
    const about = `${transfer.fromWallet.name} → ${transfer.toWallet.name}`
    const done = await answer(async () => (createdId = await store.giveBack(transfer.id)), {
      errors,
      isOpen,
      about,
    })
    if (done) {
      const confirming = isOpen()
      if (confirming) {
        close()
      }
      showSuccess('transfer.toast.returned', 'transfer.toast.returned-detail')
      if (!stillMounted()) {
        return
      }
      if (confirming) {
        await router.push({ name: 'transfers.detail', params: { id: createdId } })
      } else {
        await reload()
      }
    }
  }

  return {
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    target,
    balanceOf,
    open,
    close,
    confirm,
  }
}
