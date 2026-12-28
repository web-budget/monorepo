import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { dashboardsApi } from '@/api/dashboards'
import type { CompositionView } from '@/types'

export const useCompositionStore = defineStore('composition', () => {
  const composition = ref<CompositionView | null>(null)
  const { loading, latest, discard } = usePending()
  const load = latest()

  async function find(cut: number | 'all'): Promise<void> {
    await load(
      () => dashboardsApi.findComposition(cut),
      (found) => {
        composition.value = found
      },
    )
  }

  function reset() {
    discard()
    composition.value = null
  }

  return { composition, loading, find, reset }
})
