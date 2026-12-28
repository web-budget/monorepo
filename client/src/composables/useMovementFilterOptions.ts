import { computed, ref } from 'vue'
import { findAllPages } from '@/api/allPages'
import { financialClassificationsApi, financialCostCentersApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import type { ClassificationListView, CostCenterListView, FinancialPeriodListView } from '@/types'

const OPTIONS_PAGE_SIZE = 100

export function useMovementFilterOptions() {
  const periods = ref<FinancialPeriodListView[]>([])
  const costCenters = ref<CostCenterListView[]>([])
  const classifications = ref<ClassificationListView[]>([])
  const running = ref(0)
  const loading = computed(() => running.value > 0)

  async function tracked(fetch: () => Promise<void>) {
    running.value++
    try {
      await fetch()
    } finally {
      running.value--
    }
  }

  function loadPeriods() {
    return tracked(async () => {
      const page = await financialPeriodsApi.findAll({
        status: 'ALL',
        size: OPTIONS_PAGE_SIZE,
        sort: 'startingAt,desc',
      })
      periods.value = page.content
    })
  }

  function loadCostCenters() {
    return tracked(async () => {
      costCenters.value = await findAllPages((query) => financialCostCentersApi.findAll(query), {
        status: 'ACTIVE',
        sort: 'fullName,asc',
      })
    })
  }

  function loadClassifications() {
    return tracked(async () => {
      classifications.value = await findAllPages(
        (query) => financialClassificationsApi.findAll(query),
        { status: 'ACTIVE', sort: 'name,asc' },
      )
    })
  }

  async function load() {
    await Promise.all([loadPeriods(), loadCostCenters(), loadClassifications()])
  }

  return {
    periods,
    costCenters,
    classifications,
    loading,
    load,
    loadPeriods,
    loadCostCenters,
    loadClassifications,
  }
}
