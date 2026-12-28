import { defineStore } from 'pinia'
import { walletsApi } from '@/api/wallets'
import { useCrudResource } from '@/composables/useCrudResource'
import { createPageRequest } from '@/utils/pageRequest'
import type { StatusFilter } from '@/types'

export const useWalletsStore = defineStore('wallets', () => {
  const resource = useCrudResource(walletsApi, () =>
    createPageRequest<StatusFilter>({ sortField: 'name', direction: 'asc' }),
  )
  function reset() {
    resource.reset()
  }

  return {
    wallet: resource.current,
    pageRequest: resource.pageRequest,
    pageResponse: resource.pageResponse,
    loading: resource.loading,
    findAll: resource.findAll,
    counts: () => resource.counts(),
    findOne: resource.findOne,
    create: resource.create,
    update: resource.update,
    remove: resource.remove,
    reset,
  }
})
