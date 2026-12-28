import { ref } from 'vue'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useOpenPeriods } from '@/composables/useOpenPeriods'
import { useServerErrors } from '@/composables/useServerErrors'
import { useRecurringMovementsStore } from '@/stores/recurringMovements'
import type { RecurringExtraLaunchForm, RecurringMovementView } from '@/types'

export function useLaunchInPeriod(reload: () => Promise<unknown> | unknown) {
  const store = useRecurringMovementsStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)
  const openPeriods = useOpenPeriods()

  const target = ref<RecurringMovementView | null>(null)

  async function open(recurringMovement: RecurringMovementView) {
    errors.clear()
    lateErrors.clear()
    target.value = recurringMovement
    await errors.run(openPeriods.load)
  }

  function close() {
    target.value = null
  }

  async function confirm(recurringMovement: RecurringMovementView, form: RecurringExtraLaunchForm) {
    let created = 0
    const isOpen = () => target.value?.id === recurringMovement.id
    const succeeded = await answer(
      async () => {
        const report = await store.launchExtra(recurringMovement.id, form)
        created = report?.launched.length ?? 0
      },
      { errors, isOpen, about: recurringMovement.name },
    )
    if (!succeeded) {
      return
    }
    const period = openPeriods.periods.value.find((item) => item.id === form.financialPeriod)
    if (isOpen()) {
      close()
    }
    showSuccess(
      'recurrent-movement.toast.extra-launched',
      'recurrent-movement.toast.launched-detail',
      true,
      { count: created, period: period?.name },
    )
    if (stillMounted()) {
      await reload()
    }
  }

  return {
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    target,
    periods: openPeriods.periods,
    periodsLoaded: openPeriods.loaded,
    open,
    close,
    confirm,
  }
}
