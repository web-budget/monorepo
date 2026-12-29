import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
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
  const { messages, run } = useServerErrors()

  const target = ref<DeletablePeriod | null>(null)
  const loading = computed(() => store.loading)
  const refused = ref(false)

  function open({ id, name }: DeletablePeriod) {
    messages.value = []
    refused.value = false
    target.value = { id, name }
  }

  function close() {
    target.value = null
  }

  async function remove(id: string) {
    try {
      await store.remove(id)
    } catch (error) {
      refused.value = error instanceof ApiError && FINAL_REFUSALS.includes(error.error ?? '')
      throw error
    }
  }

  async function confirm() {
    const period = target.value!
    if (await run(() => remove(period.id))) {
      close()
      periodDashboard.reset()
      showSuccess('financial-period.toast.removed', 'financial-period.toast.removed-detail', true, {
        name: period.name,
      })
      await deleted()
    }
  }

  return { messages, target, loading, refused, open, close, confirm }
}
