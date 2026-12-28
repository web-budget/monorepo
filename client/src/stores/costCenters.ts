import { defineStore } from 'pinia'
import { ref } from 'vue'
import { costCentersApi } from '@/api/costCenters'
import { useCrudResource } from '@/composables/useCrudResource'
import { createPageRequest } from '@/utils/pageRequest'
import type { CostCenterListView, StatusFilter } from '@/types'

export const useCostCentersStore = defineStore('costCenters', () => {
  const resource = useCrudResource(costCentersApi, () =>
    createPageRequest<StatusFilter>({ sortField: 'fullName', direction: 'asc' }),
  )
  const costCenters = ref<CostCenterListView[]>([])

  const loadByName = resource.latest()

  async function findByName(text: string): Promise<void> {
    await loadByName(
      () => costCentersApi.findAll({ filter: text, status: 'ACTIVE', sort: 'fullName,asc' }),
      (page) => {
        costCenters.value = page.content
      },
    )
  }

  function reset() {
    resource.reset()
    costCenters.value = []
  }

  return {
    costCenter: resource.current,
    costCenters,
    pageRequest: resource.pageRequest,
    pageResponse: resource.pageResponse,
    loading: resource.loading,
    findAll: resource.findAll,
    counts: () => resource.counts(),
    findByName,
    findOne: resource.findOne,
    create: resource.create,
    update: resource.update,
    remove: resource.remove,
    reset,
  }
})
