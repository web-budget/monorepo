import { computed, onMounted, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { ListStateKind } from '@/components/listing/ListState.vue'
import type {
  ItemsTableItem,
  ItemsTablePageEvent,
  ItemsTableRowEvent,
  ItemsTableSortEvent,
} from '@/components/listing/itemsTable'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useNotification } from '@/composables/useNotification'
import { useListFilters, type ExtraFilters } from '@/composables/useListFilters'
import { useServerErrors } from '@/composables/useServerErrors'
import { usePending } from '@/composables/usePending'
import { useTabChange } from '@/composables/useTabChange'
import type { DefaultSort } from '@/utils/listQuery'
import type { PageRequest } from '@/utils/pageRequest'
import type { StatusCounts } from '@/utils/statusCounts'

interface ListedRow {
  id: string
  name: string
}

interface CrudListOptions<S extends string> {
  routeName: string
  entity: string
  initialStatus: S
  pageRequest: Ref<
    Pick<PageRequest<S>, 'size' | 'current' | 'sortField' | 'direction' | 'status' | 'filterText'>
  >
  pageResponse: Ref<{ content: ListedRow[]; totalElements: number }>
  loading: Ref<boolean>
  findAll: () => Promise<void>
  remove: (id: string) => Promise<void>
  counts: () => Promise<StatusCounts<S> | null>
  ready?: Promise<unknown>
  statuses: S[]
  sortFields: string[]
  defaultSort?: DefaultSort
  allStatus?: S
  extra?: ExtraFilters
}

export function useCrudList<S extends string>(options: CrudListOptions<S>) {
  const router = useRouter()
  const { t } = useI18n()
  const { confirmRemoval } = useConfirmDialog()
  const { showSuccess } = useNotification()
  const actionErrors = useServerErrors()
  const loadErrors = useServerErrors()
  const allStatus = options.allStatus ?? ('ALL' as S)

  const filters = useListFilters({
    pageRequest: options.pageRequest,
    initialStatus: options.initialStatus,
    statuses: options.statuses,
    sortFields: options.sortFields,
    defaultSort: options.defaultSort,
    extra: options.extra,
    onExternalChange: reload,
  })

  const loadFailed = ref(false)
  const initializing = ref(true)
  const busy = computed(() => options.loading.value || initializing.value)
  const counts = ref({}) as Ref<StatusCounts<S>>
  const searchedText = ref('')
  const applyLatestCounts = usePending().latestOnly()
  const searchSummary = computed(() => {
    if (searchedText.value === '') {
      return undefined
    }
    const count = options.pageResponse.value.totalElements
    return t(`${options.entity}.list.found`, { count, query: searchedText.value }, count)
  })

  const listState = computed<ListStateKind | 'table'>(() => {
    if (loadFailed.value) {
      return 'error'
    }
    const { totalElements } = options.pageResponse.value
    if (busy.value || totalElements > 0) {
      return 'table'
    }
    const request = options.pageRequest.value
    const registered = counts.value[allStatus]
    const nothingRegistered =
      registered === undefined
        ? request.status === options.initialStatus || request.status === allStatus
        : registered === 0
    return request.filterText === '' && nothingRegistered ? 'empty' : 'no-result'
  })

  const listed = useTabChange(
    () => options.pageRequest.value.status,
    () => [
      options.pageRequest.value.filterText,
      ...(options.extra?.keys ?? []).map((key) => options.extra?.values.value[key] ?? ''),
    ],
  )

  async function list() {
    listed.markListed()
    filters.writeRoute()
    searchedText.value = options.pageRequest.value.filterText
    loadFailed.value = !(await loadErrors.run(options.findAll))
    initializing.value = false
  }

  function reload() {
    void loadCounts()
    return list()
  }

  function turnPage() {
    if (listed.narrowingChanged()) {
      void loadCounts()
    }
    return list()
  }

  async function loadCounts() {
    await options.ready
    listed.markCounted()
    await applyLatestCounts(options.counts, (loaded) => {
      counts.value = loaded ?? {}
    })
  }

  function search() {
    options.pageRequest.value.current = 0
    return listed.onlyTabChanged() ? list() : reload()
  }

  function onPageChange(event: ItemsTablePageEvent) {
    options.pageRequest.value.size = event.pageSize
    options.pageRequest.value.current = event.currentPage
    return turnPage()
  }

  function onTableSorted(event: ItemsTableSortEvent) {
    options.pageRequest.value.sortField = event.sortField
    options.pageRequest.value.direction = event.sortOrder
    return turnPage()
  }

  function clearSearch() {
    const request = options.pageRequest.value
    if (request.filterText === '') {
      request.status = allStatus
    }
    request.filterText = ''
    return search()
  }

  function changeToAdd() {
    return router.push({ name: `${options.routeName}.create` })
  }

  function changeToUpdate(id: string) {
    return router.push({ name: `${options.routeName}.update`, params: { id } })
  }

  function changeToDetail({ data }: ItemsTableRowEvent<ItemsTableItem>) {
    return router.push({ name: `${options.routeName}.detail`, params: { id: data.id } })
  }

  async function remove(row: ListedRow) {
    if (!(await confirmRemoval(options.entity, row.name))) {
      return
    }
    if (await actionErrors.run(() => options.remove(row.id))) {
      showSuccess(
        `${options.entity}.toast.removed`,
        `${options.entity}.toast.removed-detail`,
        true,
        { name: row.name },
      )
      void loadCounts()
    }
  }

  onMounted(reload)

  return {
    messages: actionErrors.messages,
    loadMessages: loadErrors.messages,
    listState,
    busy,
    counts,
    searchSummary,
    reload,
    search,
    clearSearch,
    onPageChange,
    onTableSorted,
    changeToAdd,
    changeToUpdate,
    changeToDetail,
    remove,
  }
}
