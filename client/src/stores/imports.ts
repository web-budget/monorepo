import { defineStore } from 'pinia'
import { ref } from 'vue'
import { importsApi } from '@/api/imports'
import { usePending } from '@/composables/usePending'
import type {
  ImportAction,
  ImportCandidateView,
  ImportCounts,
  ImportLineQuery,
  ImportLinesBatchForm,
  ImportLineStatusFilter,
  ImportLineUpdateForm,
  ImportLineUpdateView,
  ImportLineView,
  ImportQuery,
  ImportReimbursementForm,
  ImportResultFilter,
  ImportStatusFilter,
  ImportView,
  PageQuery,
} from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { importStatusesOf, sanitizeImportStatus } from '@/utils/imports'
import type { ExtraQuery } from '@/utils/listQuery'
import {
  createPageRequest,
  createPageResponse,
  toPageQuery,
  type PageRequest,
  type PageResponse,
} from '@/utils/pageRequest'
import type { ImportListView } from '@/types'

export const IMPORT_FILTER_KEYS = ['destination', 'period', 'status']

export function sanitizeImportFilters(values: ExtraQuery): ExtraQuery {
  return { ...values, status: sanitizeImportStatus(values.status ?? '') }
}

export function toImportQuery(query: PageQuery, filters: ExtraQuery): ImportQuery {
  const statuses = importStatusesOf(filters.status ?? '')
  const [kind, destinationId] = (filters.destination ?? '').split(':')
  return {
    filter: query.filter || undefined,
    statuses: statuses.length === 0 ? undefined : statuses,
    card: kind === 'card' ? destinationId : undefined,
    wallet: kind === 'wallet' ? destinationId : undefined,
    financialPeriod: filters.period || undefined,
    page: query.page,
    size: query.size,
    sort: query.sort,
  }
}

export const LINE_STATUSES: ImportLineStatusFilter[] = ['PENDING', 'IGNORED', 'ALL']

export function toImportLineQuery(query: PageQuery): ImportLineQuery {
  const status = query.status as ImportLineStatusFilter | undefined
  return {
    filter: query.filter || undefined,
    pending: status === 'PENDING' ? true : undefined,
    actions: status === 'IGNORED' ? (['IGNORE'] satisfies ImportAction[]) : undefined,
    page: query.page,
    size: query.size,
    sort: query.sort,
  }
}

export const RESULT_STATUSES: ImportResultFilter[] = [
  'CREATED',
  'LINKED',
  'RECURRING',
  'TRANSFERS',
  'COMPARTMENTS',
  'IGNORED',
  'ALL',
]

const RESULT_ACTIONS: Record<Exclude<ImportResultFilter, 'ALL'>, ImportAction[]> = {
  CREATED: ['CREATE'],
  LINKED: ['LINK', 'INVOICE_PAYMENT'],
  RECURRING: ['LAUNCH_RECURRING', 'CREATE_RECURRING'],
  TRANSFERS: ['TRANSFER'],
  COMPARTMENTS: ['COMPARTMENT'],
  IGNORED: ['IGNORE'],
}

export function toImportResultQuery(query: PageQuery): ImportLineQuery {
  const status = query.status as ImportResultFilter
  return {
    page: query.page,
    size: query.size,
    sort: query.sort,
    actions: status === 'ALL' ? undefined : RESULT_ACTIONS[status],
  }
}

function newPageRequest() {
  return createPageRequest<ImportStatusFilter>({ status: 'READY' })
}

function newLineRequest() {
  return createPageRequest<ImportLineStatusFilter>({
    status: 'PENDING',
    sortField: 'postedOn',
    direction: 'asc',
  })
}

function newResultRequest() {
  return createPageRequest<ImportResultFilter>({
    status: 'CREATED',
    sortField: 'postedOn',
    direction: 'asc',
  })
}

export const useImportsStore = defineStore('imports', () => {
  const current = ref<ImportView | null>(null)
  const filters = ref<ExtraQuery>({})
  const pageRequest = ref<PageRequest<ImportStatusFilter>>(newPageRequest())
  const pageResponse = ref<PageResponse<ImportListView>>(createPageResponse())
  const counts = ref<ImportCounts | null>(null)
  const lineRequest = ref<PageRequest<ImportLineStatusFilter>>(newLineRequest())
  const lineResponse = ref<PageResponse<ImportLineView>>(createPageResponse())
  const resultRequest = ref<PageRequest<ImportResultFilter>>(newResultRequest())
  const resultResponse = ref<PageResponse<ImportLineView>>(createPageResponse())
  const { loading, track, write, latest, latestOnly, discard } = usePending()
  const loadPage = latest()
  const loadRecord = latestOnly()
  const loadLinePage = latest()
  const loadResultPage = latest()

  async function findAll(): Promise<void> {
    await loadPage(
      () => importsApi.findAll(toImportQuery(toPageQuery(pageRequest.value), filters.value)),
      ({ content, page }) => {
        pageResponse.value = { content, ...page }
      },
    )
  }

  const applyLatestCounts = latestOnly()

  async function fetchCounts() {
    try {
      return await importsApi.counts(toImportQuery(toPageQuery(pageRequest.value), filters.value))
    } catch (error) {
      markHandled(error)
      return null
    }
  }

  async function loadCounts(): Promise<void> {
    await applyLatestCounts(fetchCounts, (loaded) => {
      counts.value = loaded
    })
  }

  function findOne(id: string, silent = false): Promise<ImportView> {
    return track(() => loadRecord(() => importsApi.findById(id, silent), keep))
  }

  function refresh(id: string, wanted: () => boolean): Promise<ImportView> {
    return loadRecord(
      () => importsApi.findById(id),
      (view) => {
        if (wanted()) {
          keep(view)
        }
      },
    )
  }

  async function findLines(id: string): Promise<void> {
    await loadLinePage(
      () => importsApi.findLines(id, toImportLineQuery(toPageQuery(lineRequest.value))),
      ({ content, page }) => {
        lineResponse.value = { content, ...page }
      },
    )
  }

  async function findResults(id: string): Promise<void> {
    await loadResultPage(
      () => importsApi.findLines(id, toImportResultQuery(toPageQuery(resultRequest.value))),
      ({ content, page }) => {
        resultResponse.value = { content, ...page }
      },
    )
  }

  function keep(view: ImportView) {
    current.value = view
  }

  function keepSame(view: ImportView) {
    if (current.value?.id === view.id) {
      keep(view)
    }
  }

  function undo(id: string): Promise<ImportView> {
    return write(() => importsApi.undo(id), keepSame)
  }

  function updateLine(
    id: string,
    lineId: string,
    form: ImportLineUpdateForm,
  ): Promise<ImportLineUpdateView> {
    return track(() => importsApi.updateLine(id, lineId, form))
  }

  function updateLines(id: string, form: ImportLinesBatchForm): Promise<void> {
    return track(() => importsApi.updateLines(id, form))
  }

  function candidates(id: string, lineId: string): Promise<ImportCandidateView[]> {
    return track(() => importsApi.candidates(id, lineId))
  }

  function save(id: string): Promise<ImportView> {
    return write(() => importsApi.save(id), keepSame)
  }

  function saveReimbursement(id: string, form: ImportReimbursementForm): Promise<ImportView> {
    return write(() => importsApi.saveReimbursement(id, form), keepSame)
  }

  function removeReimbursement(id: string): Promise<ImportView> {
    return write(() => importsApi.removeReimbursement(id), keepSame)
  }

  function create(form: FormData): Promise<string> {
    return track(async () => (await importsApi.create(form)).id)
  }

  function remove(id: string): Promise<void> {
    return track(() => importsApi.remove(id))
  }

  function reset() {
    discard()
    current.value = null
    filters.value = {}
    pageRequest.value = newPageRequest()
    pageResponse.value = createPageResponse()
    counts.value = null
    lineRequest.value = newLineRequest()
    lineResponse.value = createPageResponse()
    resultRequest.value = newResultRequest()
    resultResponse.value = createPageResponse()
  }

  return {
    current,
    filters,
    pageRequest,
    pageResponse,
    counts,
    lineRequest,
    lineResponse,
    resultRequest,
    resultResponse,
    loading,
    findAll,
    findLines,
    findResults,
    undo,
    updateLine,
    updateLines,
    candidates,
    save,
    saveReimbursement,
    removeReimbursement,
    loadCounts,
    findOne,
    refresh,
    create,
    remove,
    reset,
  }
})
