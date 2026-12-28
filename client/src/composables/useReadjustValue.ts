import { ref } from 'vue'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useRecurringMovementsStore } from '@/stores/recurringMovements'
import type { RecurringValueForm } from '@/types'

interface ReadjustTarget {
  id: string
  name: string
  value: number
}

export function useReadjustValue(reload: () => Promise<unknown> | unknown) {
  const store = useRecurringMovementsStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)

  const target = ref<ReadjustTarget | null>(null)

  function open({ id, name, value }: ReadjustTarget) {
    errors.clear()
    lateErrors.clear()
    target.value = { id, name, value }
  }

  function close() {
    target.value = null
  }

  async function confirm(recurringMovement: ReadjustTarget, form: RecurringValueForm) {
    const isOpen = () => target.value?.id === recurringMovement.id
    const request = { errors, isOpen, about: recurringMovement.name }
    if (await answer(() => store.readjust(recurringMovement.id, form), request)) {
      if (isOpen()) {
        close()
      }
      showSuccess(
        'recurrent-movement.toast.readjusted',
        'recurrent-movement.toast.readjusted-detail',
        true,
        { name: recurringMovement.name },
      )
      if (stillMounted()) {
        await reload()
      }
    }
  }

  return {
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    target,
    open,
    close,
    confirm,
  }
}
