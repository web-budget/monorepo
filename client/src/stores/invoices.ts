import { defineStore } from 'pinia'
import { ref } from 'vue'
import { findAllPages } from '@/api/allPages'
import { cardPurchasesApi } from '@/api/cardPurchases'
import { invoicesApi } from '@/api/invoices'
import { usePending } from '@/composables/usePending'
import type {
  CardPurchaseListView,
  InvoiceQuery,
  InvoiceStatus,
  InvoiceStatusFilter,
  InvoiceView,
  PageQuery,
} from '@/types'
import type { ExtraQuery } from '@/utils/listQuery'
import {
  createPageRequest,
  createPageResponse,
  toPageQuery,
  type PageRequest,
  type PageResponse,
} from '@/utils/pageRequest'
import { markHandled } from '@/utils/handledErrors'
import { ALL_PERIODS } from '@/utils/periods'
import { toStatusCounts, type StatusCounts } from '@/utils/statusCounts'

export const INVOICE_FILTER_KEYS = ['period', 'card']

export function toInvoiceQuery(query: PageQuery, filters: ExtraQuery): InvoiceQuery {
  const status = query.status as InvoiceStatusFilter | undefined
  return {
    card: filters.card || undefined,
    financialPeriod: filters.period && filters.period !== ALL_PERIODS ? filters.period : undefined,
    statuses: status === undefined || status === 'ALL' ? undefined : [status as InvoiceStatus],
    page: query.page,
    size: query.size,
    sort: query.sort,
  }
}

function newPageRequest() {
  return createPageRequest<InvoiceStatusFilter>({ status: 'ALL' })
}

export const useInvoicesStore = defineStore('invoices', () => {
  const invoice = ref<InvoiceView | null>(null)
  const filters = ref<ExtraQuery>({})
  const pageRequest = ref<PageRequest<InvoiceStatusFilter>>(newPageRequest())
  const pageResponse = ref<PageResponse<InvoiceView>>(createPageResponse())
  const purchases = ref<CardPurchaseListView[]>([])
  const purchasesInvoice = ref('')
  const { loading, write, latest, discard } = usePending()
  const loadPage = latest()
  const loadInvoice = latest()
  const loadPurchases = latest()

  async function findAll(): Promise<void> {
    await loadPage(
      () => invoicesApi.findAll(toInvoiceQuery(toPageQuery(pageRequest.value), filters.value)),
      ({ content, page }) => {
        pageResponse.value = { content, ...page }
      },
    )
  }

  async function counts(): Promise<StatusCounts<InvoiceStatusFilter> | null> {
    try {
      const query = toInvoiceQuery({ status: 'ALL' }, filters.value)
      return toStatusCounts(await invoicesApi.counts(query))
    } catch (error) {
      markHandled(error)
      return null
    }
  }

  function findOne(id: string): Promise<InvoiceView> {
    return loadInvoice(
      () => invoicesApi.findById(id),
      (found) => {
        invoice.value = found
      },
    )
  }

  async function findPurchases(id: string): Promise<void> {
    await loadPurchases(
      () =>
        findAllPages((query) => cardPurchasesApi.findAll({ ...query, invoice: id }), {
          sort: 'purchasedOn,desc',
        }),
      (found) => {
        purchasesInvoice.value = id
        purchases.value = found
      },
    )
  }

  function close(id: string): Promise<InvoiceView> {
    return write(
      () => invoicesApi.close(id),
      (closed) => {
        if (invoice.value?.id === closed.id) {
          invoice.value = closed
        }
      },
    )
  }

  function reset() {
    discard()
    invoice.value = null
    filters.value = {}
    pageRequest.value = newPageRequest()
    pageResponse.value = createPageResponse()
    purchases.value = []
    purchasesInvoice.value = ''
  }

  return {
    invoice,
    filters,
    pageRequest,
    pageResponse,
    purchases,
    purchasesInvoice,
    loading,
    findAll,
    counts,
    findOne,
    findPurchases,
    close,
    reset,
  }
})
