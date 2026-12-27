import { defineStore } from 'pinia'
import { ref } from 'vue'
import { compartmentsApi } from '@/api/compartments'
import { usePending } from '@/composables/usePending'
import {
  createPageRequest,
  createPageResponse,
  toPageQuery,
  type PageResponse,
} from '@/utils/pageRequest'
import type {
  CompartmentCreateForm,
  CompartmentMovementForm,
  CompartmentMovementResult,
  CompartmentMovementView,
  CompartmentUpdateForm,
  CompartmentView,
} from '@/types'

export const useCompartmentsStore = defineStore('compartments', () => {
  const compartments = ref<CompartmentView[]>([])
  const compartment = ref<CompartmentView | null>(null)
  const pageRequest = ref(createPageRequest<'ALL'>({ status: 'ALL' }))
  const pageResponse = ref<PageResponse<CompartmentMovementView>>(createPageResponse())
  const { loading, track, latest, discard } = usePending()
  const loadList = latest()
  const loadRecord = latest()
  const loadMovements = latest()

  async function findAll(walletId: string): Promise<void> {
    await loadList(
      () => compartmentsApi.findAll(walletId),
      (found) => {
        compartments.value = found
      },
    )
  }

  async function findOne(walletId: string, compartmentId: string): Promise<void> {
    await loadRecord(
      () => compartmentsApi.findById(walletId, compartmentId),
      (found) => {
        compartment.value = found
      },
    )
  }

  function create(walletId: string, form: CompartmentCreateForm): Promise<string> {
    return track(() => compartmentsApi.create(walletId, form))
  }

  function update(
    walletId: string,
    compartmentId: string,
    form: CompartmentUpdateForm,
  ): Promise<CompartmentView> {
    return track(() => compartmentsApi.update(walletId, compartmentId, form))
  }

  function remove(walletId: string, compartmentId: string): Promise<void> {
    return track(() => compartmentsApi.remove(walletId, compartmentId))
  }

  function move(
    walletId: string,
    compartmentId: string,
    form: CompartmentMovementForm,
  ): Promise<CompartmentMovementResult> {
    return track(() => compartmentsApi.move(walletId, compartmentId, form))
  }

  async function findMovements(walletId: string, compartmentId: string): Promise<void> {
    await loadMovements(
      () => {
        const query = toPageQuery(pageRequest.value)
        return compartmentsApi.findMovements(walletId, compartmentId, {
          page: query.page,
          size: query.size,
          sort: query.sort,
        })
      },
      ({ content, page }) => {
        pageResponse.value = { content, ...page }
      },
    )
  }

  function findPosition(
    walletId: string,
    compartmentId: string,
    movementId: string,
    sort?: string,
  ): Promise<number> {
    return track(async () => {
      const response = await compartmentsApi.findPosition(walletId, compartmentId, movementId, sort)
      return response.position
    })
  }

  function reset() {
    discard()
    compartments.value = []
    compartment.value = null
    pageRequest.value = createPageRequest<'ALL'>({ status: 'ALL' })
    pageResponse.value = createPageResponse()
  }

  return {
    compartments,
    compartment,
    pageRequest,
    pageResponse,
    loading,
    findAll,
    findOne,
    create,
    update,
    remove,
    move,
    findMovements,
    findPosition,
    reset,
  }
})
