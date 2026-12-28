import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { findAllPages } from '@/api/allPages'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import { movementsApi } from '@/api/movements'
import { periodResultsApi } from '@/api/periodResults'
import type {
  AccumulatedView,
  ClosingSummaryView,
  FinancialPeriodResultView,
  MovementListView,
} from '@/types'

export const usePeriodClosingStore = defineStore('periodClosing', () => {
  const summary = ref<ClosingSummaryView | null>(null)
  const result = ref<FinancialPeriodResultView | null>(null)
  const accumulated = ref<AccumulatedView | null>(null)
  const pendencies = ref<MovementListView[]>([])
  const loadedPeriod = ref('')
  const { loading, track, latest, discard } = usePending()
  const loadPeriod = latest()
  const invoices = computed(() => summary.value?.invoices ?? [])

  let session = 0

  async function load(financialPeriod: string): Promise<void> {
    const issuedIn = session
    await loadPeriod(
      () =>
        Promise.all([
          financialPeriodsApi.findClosing(financialPeriod),
          financialPeriodsApi.findResult(financialPeriod),
          periodResultsApi.findAccumulated(),
          findAllPages((query) =>
            movementsApi.findAll({
              ...query,
              statuses: ['OPEN'],
              financialPeriods: [financialPeriod],
              sort: 'dueDate,asc',
            }),
          ),
        ]),
      ([loadedSummary, loadedResult, loadedAccumulated, openMovements]) => {
        loadedPeriod.value = financialPeriod
        summary.value = loadedSummary
        result.value = loadedResult
        accumulated.value = loadedAccumulated
        pendencies.value = openMovements
      },
    ).catch((error: unknown) => {
      if (issuedIn === session) {
        loadedPeriod.value = ''
      }
      throw error
    })
  }

  function move(id: string, financialPeriod: string) {
    return track(() => movementsApi.move(id, financialPeriod))
  }

  function close(financialPeriod: string) {
    return track(() => financialPeriodsApi.close(financialPeriod))
  }

  function closeInvoice(id: string) {
    return track(() => invoicesApi.close(id))
  }

  function reset() {
    session++
    discard()
    loadedPeriod.value = ''
    summary.value = null
    result.value = null
    accumulated.value = null
    pendencies.value = []
  }

  return {
    summary,
    result,
    accumulated,
    pendencies,
    loadedPeriod,
    invoices,
    loading,
    load,
    move,
    close,
    closeInvoice,
    reset,
  }
})
