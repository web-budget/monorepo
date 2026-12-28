import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { dashboardsApi } from '@/api/dashboards'
import type { OverviewView } from '@/types'

export const useOverviewStore = defineStore('overview', () => {
  const overview = ref<OverviewView | null>(null)
  const { loading, latest, discard } = usePending()
  const load = latest()

  async function find(cut: number | 'all'): Promise<void> {
    await load(
      () => dashboardsApi.findOverview(cut),
      (found) => {
        overview.value = found
      },
    )
  }

  function reset() {
    discard()
    overview.value = null
  }

  return { overview, loading, find, reset }
})
