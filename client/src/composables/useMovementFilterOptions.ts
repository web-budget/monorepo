import { ref } from 'vue'
import { findAllPages } from '@/api/allPages'
import { financialClassificationsApi, financialCostCentersApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import type { ClassificationListView, CostCenterListView, FinancialPeriodListView } from '@/types'

const OPTIONS_PAGE_SIZE = 100

export function useMovementFilterOptions() {
  const periods = ref<FinancialPeriodListView[]>([])
  const costCenters = ref<CostCenterListView[]>([])
  const classifications = ref<ClassificationListView[]>([])
  const loading = ref(false)

  async function load() {
    loading.value = true
    try {
      const [periodPage, loadedCostCenters, loadedClassifications] = await Promise.all([
        financialPeriodsApi.findAll({
          status: 'ALL',
          size: OPTIONS_PAGE_SIZE,
          sort: 'startingAt,desc',
        }),
        findAllPages((query) => financialCostCentersApi.findAll(query), {
          status: 'ACTIVE',
          sort: 'fullName,asc',
        }),
        findAllPages((query) => financialClassificationsApi.findAll(query), {
          status: 'ACTIVE',
          sort: 'name,asc',
        }),
      ])
      periods.value = periodPage.content
      costCenters.value = loadedCostCenters
      classifications.value = loadedClassifications
    } finally {
      loading.value = false
    }
  }

  return { periods, costCenters, classifications, loading, load }
}
