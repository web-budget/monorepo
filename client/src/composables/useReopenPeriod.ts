import { computed, ref } from 'vue'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'

interface ReopenablePeriod {
  id: string
  name: string
}

export function useReopenPeriod(reload: () => Promise<unknown> | unknown) {
  const store = useFinancialPeriodsStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)

  const target = ref<ReopenablePeriod | null>(null)
  const loading = computed(() => store.loading)

  function open(period: ReopenablePeriod) {
    errors.clear()
    lateErrors.clear()
    target.value = period
  }

  function close() {
    target.value = null
  }

  async function confirm() {
    const period = target.value!
    const isOpen = () => target.value?.id === period.id
    const request = { errors, isOpen, about: period.name }
    if (await answer(() => store.reopen(period.id), request)) {
      if (isOpen()) {
        close()
      }
      showSuccess('period-closing.toast.reopened', 'period-closing.toast.reopened-detail', true, {
        name: period.name,
      })
      if (stillMounted()) {
        await reload()
      }
    }
  }

  return {
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    target,
    loading,
    open,
    close,
    confirm,
  }
}
