import { computed, ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'
import { usePeriodDashboardStore } from '@/stores/periodDashboard'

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

  function open({ id, name }: DeletablePeriod) {
    messages.value = []
    target.value = { id, name }
  }

  function close() {
    target.value = null
  }

  async function confirm() {
    const period = target.value!
    if (await run(() => store.remove(period.id))) {
      close()
      periodDashboard.reset()
      showSuccess('financial-period.toast.removed', 'financial-period.toast.removed-detail', true, {
        name: period.name,
      })
      await deleted()
    }
  }

  return { messages, target, loading, open, close, confirm }
}
