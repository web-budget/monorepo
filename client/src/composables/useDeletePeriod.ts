import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'
import { usePeriodDashboardStore } from '@/stores/periodDashboard'

const FINAL_REFUSALS = [
  'financial-period-not-latest',
  'financial-period-not-open',
  'financial-period-with-movements',
  'financial-period-with-moved-launches',
  'financial-period-with-purchases',
  'financial-period-with-undoable-imports',
]

interface DeletablePeriod {
  id: string
  name: string
}

export function useDeletePeriod(deleted: () => Promise<unknown> | unknown) {
  const store = useFinancialPeriodsStore()
  const periodDashboard = usePeriodDashboardStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)

  const target = ref<DeletablePeriod | null>(null)
  const loading = computed(() => store.loading)
  const refused = ref(false)

  function open({ id, name }: DeletablePeriod) {
    errors.clear()
    lateErrors.clear()
    refused.value = false
    target.value = { id, name }
  }

  function close() {
    target.value = null
  }

  async function remove(id: string, isOpen: () => boolean) {
    try {
      await store.remove(id)
    } catch (error) {
      if (isOpen()) {
        refused.value = error instanceof ApiError && FINAL_REFUSALS.includes(error.error ?? '')
      }
      throw error
    }
  }

  async function confirm() {
    const period = target.value!
    const isOpen = () => target.value?.id === period.id
    const done = await answer(() => remove(period.id, isOpen), {
      isOpen,
      errors,
      about: period.name,
    })
    if (done) {
      if (isOpen()) {
        close()
      }
      showSuccess('financial-period.toast.removed', 'financial-period.toast.removed-detail', true, {
        name: period.name,
      })
      if (stillMounted()) {
        periodDashboard.reset()
        await deleted()
      }
    }
  }

  return {
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    target,
    loading,
    refused,
    open,
    close,
    confirm,
  }
}
