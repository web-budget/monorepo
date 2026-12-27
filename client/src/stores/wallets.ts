import { defineStore } from 'pinia'
import { ref } from 'vue'
import { walletsApi } from '@/api/wallets'
import { useCrudResource } from '@/composables/useCrudResource'
import { createPageRequest } from '@/utils/pageRequest'
import type { StatusFilter, WalletListView } from '@/types'

export const useWalletsStore = defineStore('wallets', () => {
  const resource = useCrudResource(walletsApi, () =>
    createPageRequest<StatusFilter>({ sortField: 'name', direction: 'asc' }),
  )
  const wallets = ref<WalletListView[]>([])

  const loadByName = resource.latest()

  async function findByName(text: string): Promise<void> {
    await loadByName(
      () => walletsApi.findAll({ filter: text, status: 'ACTIVE' }),
      (page) => {
        wallets.value = page.content
      },
    )
  }

  function reset() {
    resource.reset()
    wallets.value = []
  }

  return {
    wallet: resource.current,
    wallets,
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
