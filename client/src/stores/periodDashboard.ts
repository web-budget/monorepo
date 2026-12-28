import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { dashboardsApi } from '@/api/dashboards'
import { financialPeriodsApi } from '@/api/financialPeriods'
import type { FinancialPeriodListView, PeriodDashboardView } from '@/types'

const PERIODS_PAGE_SIZE = 100

export const usePeriodDashboardStore = defineStore('periodDashboard', () => {
  const dashboard = ref<PeriodDashboardView | null>(null)
  const periods = ref<FinancialPeriodListView[]>([])
  const { loading, latest, discard } = usePending()
  const loadPeriods = latest()
  const loadDashboard = latest()

  async function findPeriods(): Promise<void> {
    await loadPeriods(
      () =>
        financialPeriodsApi.findAll({
          status: 'ALL',
          size: PERIODS_PAGE_SIZE,
          sort: 'endingAt,desc',
        }),
      (page) => {
        periods.value = page.content
      },
    )
  }

  async function find(financialPeriod?: string): Promise<void> {
    await loadDashboard(
      () => dashboardsApi.findPeriod(financialPeriod),
      (found) => {
        dashboard.value = found
      },
    )
  }

  function reset() {
    discard()
    dashboard.value = null
    periods.value = []
  }

  return { dashboard, periods, loading, findPeriods, find, reset }
})
