import { computed, onMounted, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { ItemsTableItem, ItemsTableRowEvent } from '@/components/listing/itemsTable'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useNotification } from '@/composables/useNotification'
import type { ExtraFilters } from '@/composables/useListFilters'
import { useListPage } from '@/composables/useListPage'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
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
  applyDefaults?: () => unknown
}

export function useCrudList<S extends string>(options: CrudListOptions<S>) {
  const router = useRouter()
  const { t } = useI18n()
  const { confirmRemoval } = useConfirmDialog()
  const { showSuccess } = useNotification()
  const actionErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(actionErrors)
  const allStatus = options.allStatus ?? ('ALL' as S)

  const counts = ref({}) as Ref<StatusCounts<S>>
  const searchedText = ref('')
  let listedRequest = ''
  const applyLatestCounts = usePending().latestOnly()
  const searchSummary = computed(() => {
    if (searchedText.value === '') {
      return undefined
    }
    const count = options.pageResponse.value.totalElements
    return t(`${options.entity}.list.found`, { count, query: searchedText.value }, count)
  })

  const listed = useTabChange(
    () => options.pageRequest.value.status,
    () => [
      options.pageRequest.value.filterText,
      ...(options.extra?.keys ?? []).map((key) => options.extra?.values.value[key] ?? ''),
    ],
  )

  const page = useListPage({
    pageRequest: options.pageRequest,
    pageResponse: options.pageResponse,
    loading: options.loading,
    initialStatus: options.initialStatus,
    statuses: options.statuses,
    sortFields: options.sortFields,
    defaultSort: options.defaultSort,
    extra: options.extra,
    applyDefaults: options.applyDefaults,
    onExternalChange: reload,
    fetch: options.findAll,
    turn: turnPage,
    emptyState: () => {
      const request = options.pageRequest.value
      const registered = counts.value[allStatus]
      const nothingRegistered =
        registered === undefined
          ? request.status === options.initialStatus || request.status === allStatus
          : registered === 0
      return request.filterText === '' && nothingRegistered ? 'empty' : 'no-result'
    },
  })

  function list(): Promise<void> {
    const { current, size, sortField, direction, status, filterText } = options.pageRequest.value
    listedRequest = JSON.stringify([
      current,
      size,
      sortField,
      direction,
      status,
      filterText,
      options.extra?.values.value,
    ])
    listed.markListed()
    searchedText.value = options.pageRequest.value.filterText
    return page.load()
  }

  function reload() {
    void loadCounts()
    return list()
  }

  function turnPage(): Promise<void> {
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

  function stepBackFromEmptyPage(): boolean {
    const request = options.pageRequest.value
    if (options.pageResponse.value.content.length > 0 || request.current === 0) {
      return false
    }
    request.current -= 1
    return true
  }

  async function reloadAfterRemoval(removedFrom: string) {
    if (listedRequest !== removedFrom) {
      await reload()
      return
    }
    stepBackFromEmptyPage()
    const reloading = reload()
    const reloaded = listedRequest
    await reloading
    if (listedRequest === reloaded && !page.loadFailed.value && stepBackFromEmptyPage()) {
      await list()
    }
  }

  async function remove(row: ListedRow) {
    if (!(await confirmRemoval(options.entity, row.name))) {
      return
    }
    const removedFrom = listedRequest
    if (await answer(() => options.remove(row.id), { errors: actionErrors })) {
      showSuccess(
        `${options.entity}.toast.removed`,
        `${options.entity}.toast.removed-detail`,
        true,
        { name: row.name },
      )
      if (stillMounted()) {
        await reloadAfterRemoval(removedFrom)
      }
    }
  }

  onMounted(reload)

  return {
    messages: actionErrors.messages,
    loadMessages: page.loadErrors.messages,
    listState: page.listState,
    busy: page.busy,
    counts,
    searchSummary,
    reload,
    search,
    clearSearch,
    onPageChange: page.onPageChange,
    onTableSorted: page.onTableSorted,
    changeToAdd,
    changeToUpdate,
    changeToDetail,
    remove,
  }
}
