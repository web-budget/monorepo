import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { usePending } from '@/composables/usePending'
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

const PENDING_PAGE_SIZE = 100

export const usePeriodClosingStore = defineStore('periodClosing', () => {
  const summary = ref<ClosingSummaryView | null>(null)
  const result = ref<FinancialPeriodResultView | null>(null)
  const accumulated = ref<AccumulatedView | null>(null)
  const pendencies = ref<MovementListView[]>([])
  const loadedPeriod = ref('')
  const { loading, track, latest, discard } = usePending()
  const loadPeriod = latest()
  const invoices = computed(() => summary.value?.invoices ?? [])

  async function load(financialPeriod: string): Promise<void> {
    await loadPeriod(
      () =>
        Promise.all([
          financialPeriodsApi.findClosing(financialPeriod),
          financialPeriodsApi.findResult(financialPeriod),
          periodResultsApi.findAccumulated(),
          movementsApi.findAll({
            statuses: ['OPEN'],
            financialPeriods: [financialPeriod],
            size: PENDING_PAGE_SIZE,
            sort: 'dueDate,asc',
          }),
        ]),
      ([loadedSummary, loadedResult, loadedAccumulated, openPage]) => {
        loadedPeriod.value = financialPeriod
        summary.value = loadedSummary
        result.value = loadedResult
        accumulated.value = loadedAccumulated
        pendencies.value = openPage.content
      },
    )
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
