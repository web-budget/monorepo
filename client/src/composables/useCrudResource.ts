import { ref, type Ref } from 'vue'
import { usePending } from '@/composables/usePending'
import type { PagedResponse, PageQuery } from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { toStatusCounts, type StatusCounts } from '@/utils/statusCounts'
import {
  createPageResponse,
  toPageQuery,
  type PageRequest,
  type PageResponse,
} from '@/utils/pageRequest'

export interface CrudApi<L, V, C, U> {
  findAll(query: PageQuery): Promise<PagedResponse<L>>
  counts(query: PageQuery): Promise<Record<string, number>>
  findById(id: string): Promise<V>
  create(form: C): Promise<string>
  update(id: string, form: U): Promise<V>
  remove(id: string): Promise<void>
}

export function useCrudResource<
  L extends { id: string },
  V extends { id: string },
  C,
  U,
  S extends string,
>(api: CrudApi<L, V, C, U>, initialPageRequest: () => PageRequest<S>) {
  const pageRequest = ref(initialPageRequest()) as Ref<PageRequest<S>>
  const pageResponse = ref(createPageResponse<L>()) as Ref<PageResponse<L>>
  const current = ref(null) as Ref<V | null>
  const pending = usePending()
  const { loading, track, write } = pending
  const loadPage = pending.latest()
  const loadRecord = pending.latest()

  async function findAll(): Promise<void> {
    await loadPage(
      () => api.findAll(toPageQuery(pageRequest.value)),
      ({ content, page }) => {
        pageResponse.value = { content, ...page }
      },
    )
  }

  async function counts(keepSearch = false): Promise<StatusCounts<S> | null> {
    try {
      const filter = keepSearch ? pageRequest.value.filterText : ''
      return toStatusCounts<S>(await api.counts({ filter, status: 'ALL' }))
    } catch (error) {
      markHandled(error)
      return null
    }
  }

  function findOne(id: string): Promise<V> {
    current.value = null
    return loadRecord(
      () => api.findById(id),
      (found) => {
        current.value = found
      },
    )
  }

  function create(form: C): Promise<string> {
    return track(() => api.create(form))
  }

  function update(id: string, form: U): Promise<V> {
    return write(
      () => api.update(id, form),
      (updated) => {
        if (current.value?.id === updated.id) {
          current.value = updated
        }
      },
    )
  }

  async function remove(id: string): Promise<void> {
    await write(
      () => api.remove(id),
      () => {
        const remaining = pageResponse.value.content.filter((row) => row.id !== id)
        const removed = pageResponse.value.content.length - remaining.length
        pageResponse.value = {
          ...pageResponse.value,
          content: remaining,
          totalElements: pageResponse.value.totalElements - removed,
        }
        if (current.value?.id === id) {
          current.value = null
        }
      },
    )
  }

  function reset() {
    pending.discard()
    pageRequest.value = initialPageRequest()
    pageResponse.value = createPageResponse<L>()
    current.value = null
  }

  return {
    pageRequest,
    pageResponse,
    current,
    loading,
    track,
    write,
    latest: pending.latest,
    latestOnly: pending.latestOnly,
    findAll,
    counts,
    findOne,
    create,
    update,
    remove,
    reset,
  }
}
