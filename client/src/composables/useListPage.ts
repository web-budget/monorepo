import { computed, ref } from 'vue'
import type { ListStateKind } from '@/components/listing/ListState.vue'
import type { ItemsTablePageEvent, ItemsTableSortEvent } from '@/components/listing/itemsTable'
import { useListFilters, type ListFiltersOptions } from '@/composables/useListFilters'
import { useServerErrors } from '@/composables/useServerErrors'

type Fetch = () => Promise<unknown>

interface ListPageOptions<S extends string> extends ListFiltersOptions<S> {
  pageResponse: { readonly value: { totalElements: number } }
  loading: { readonly value: boolean }
  fetch: Fetch
  ready?: Promise<unknown>
  skip?: () => boolean
  emptyState?: () => 'empty' | 'no-result'
  turn?: () => unknown
  sortsFromFirstPage?: boolean
}

export function useListPage<S extends string>(options: ListPageOptions<S>) {
  const { writeRoute } = useListFilters(options)
  const loadErrors = useServerErrors()
  const loadFailed = ref(false)
  const initializing = ref(true)
  const busy = computed(() => options.loading.value || initializing.value)

  const listState = computed<ListStateKind | 'table'>(() => {
    if (loadFailed.value) {
      return 'error'
    }
    if (busy.value || options.pageResponse.value.totalElements > 0) {
      return 'table'
    }
    return options.emptyState?.() ?? 'empty'
  })

  async function list(fetch: Fetch) {
    loadFailed.value = !(await loadErrors.run(fetch))
  }

  async function load(fetch: Fetch = options.fetch, alongside?: Fetch) {
    if (options.ready) {
      await options.ready
    }
    writeRoute()
    if (!options.skip?.()) {
      await Promise.all([list(fetch), alongside?.()])
    }
    initializing.value = false
  }

  function turnPage() {
    return options.turn ? options.turn() : load()
  }

  function onPageChange(event: ItemsTablePageEvent) {
    options.pageRequest.value.size = event.pageSize
    options.pageRequest.value.current = event.currentPage
    return turnPage()
  }

  function onTableSorted(event: ItemsTableSortEvent) {
    options.pageRequest.value.sortField = event.sortField
    options.pageRequest.value.direction = event.sortOrder
    if (options.sortsFromFirstPage) {
      options.pageRequest.value.current = 0
    }
    return turnPage()
  }

  return {
    busy,
    initializing,
    loadFailed,
    listState,
    loadErrors,
    writeRoute,
    load,
    onPageChange,
    onTableSorted,
  }
}
