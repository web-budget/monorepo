import { defineStore } from 'pinia'
import { ref } from 'vue'
import { reconciliationsApi } from '@/api/reconciliations'
import { walletEntriesApi } from '@/api/walletEntries'
import type {
  PagedResponse,
  ReconciliationBalanceView,
  ReconciliationForm,
  ReconciliationResultView,
  ReconciliationView,
  StatementQuery,
  StatementSummary,
  WalletEntryDirectionFilter,
  WalletEntryOrigin,
} from '@/types'
import { usePending } from '@/composables/usePending'
import { markHandled } from '@/utils/handledErrors'
import type { ExtraQuery } from '@/utils/listQuery'
import { amountOf } from '@/utils/money'
import {
  createPageRequest,
  createPageResponse,
  toPageQuery,
  type PageRequest,
  type PageResponse,
} from '@/utils/pageRequest'
import type { WalletEntryView } from '@/types'

export const STATEMENT_ADVANCED_KEYS = ['from', 'to', 'period', 'origin', 'min', 'max']

export const STATEMENT_FILTER_KEYS = ['wallet', ...STATEMENT_ADVANCED_KEYS]

export const WALLET_ENTRY_ORIGINS: WalletEntryOrigin[] = [
  'INCOME',
  'EXPENSE',
  'REVERSAL',
  'ADJUSTMENT',
  'TRANSFER',
  'INVOICE_PAYMENT',
  'COMPARTMENT',
]

export function sanitizeStatementFilters(values: ExtraQuery): ExtraQuery {
  return {
    ...values,
    origin: WALLET_ENTRY_ORIGINS.some((origin) => origin === values.origin) ? values.origin! : '',
    min: amountOf(values.min) === undefined ? '' : values.min!,
    max: amountOf(values.max) === undefined ? '' : values.max!,
  }
}

export function toStatementFilter(request: PageRequest, filters: ExtraQuery): StatementQuery {
  const direction = request.status as WalletEntryDirectionFilter
  return {
    filter: request.filterText || undefined,
    direction: direction === 'ALL' ? undefined : direction,
    from: filters.from || undefined,
    to: filters.to || undefined,
    financialPeriod: filters.period || undefined,
    origins: filters.origin ? [filters.origin as WalletEntryOrigin] : undefined,
    minValue: amountOf(filters.min),
    maxValue: amountOf(filters.max),
  }
}

export function toStatementQuery(request: PageRequest, filters: ExtraQuery): StatementQuery {
  const { page, size, sort } = toPageQuery(request)
  return { ...toStatementFilter(request, filters), page, size, sort }
}

export const useStatementStore = defineStore('statement', () => {
  const filters = ref<ExtraQuery>({})
  const pageRequest = ref(createPageRequest<WalletEntryDirectionFilter>({ status: 'ALL' }))
  const pageResponse = ref<PageResponse<WalletEntryView>>(createPageResponse())
  const summary = ref<StatementSummary | null>(null)
  const { loading, track, latest, discard } = usePending()
  const loadPage = latest()
  const loadSummary = latest()

  async function findAll(): Promise<void> {
    await loadPage(
      () =>
        walletEntriesApi.findStatement(
          filters.value.wallet ?? '',
          toStatementQuery(pageRequest.value, filters.value),
        ),
      ({ content, page }) => {
        pageResponse.value = { content, ...page }
      },
    )
  }

  function discardPage() {
    discard()
    pageResponse.value = createPageResponse()
  }

  async function countWith(extra: ExtraQuery): Promise<number | null> {
    if (!extra.wallet) {
      return null
    }
    try {
      const { page } = await walletEntriesApi.findStatement(extra.wallet, {
        ...toStatementFilter(pageRequest.value, extra),
        page: 0,
        size: 1,
      })
      return page.totalElements
    } catch (error) {
      markHandled(error)
      return null
    }
  }

  async function findSummary(): Promise<void> {
    await loadSummary(
      () =>
        walletEntriesApi.findSummary(
          filters.value.wallet ?? '',
          toStatementFilter(pageRequest.value, filters.value),
        ),
      (found) => {
        summary.value = found
      },
    )
  }

  function findEntry(walletId: string, entryId: string): Promise<WalletEntryView> {
    return track(() => walletEntriesApi.findEntry(walletId, entryId))
  }

  function findReconciliationBalance(walletId: string): Promise<ReconciliationBalanceView> {
    return track(() => reconciliationsApi.findBalance(walletId))
  }

  function reconcile(
    walletId: string,
    form: ReconciliationForm,
  ): Promise<ReconciliationResultView> {
    return track(() => reconciliationsApi.reconcile(walletId, form))
  }

  function findReconciliations(
    walletId: string,
    page: number,
    size: number,
  ): Promise<PagedResponse<ReconciliationView>> {
    return track(() => reconciliationsApi.findAll(walletId, { page, size }))
  }

  async function findReconciliationPosition(
    walletId: string,
    reconciliationId: string,
  ): Promise<number> {
    const { position } = await reconciliationsApi.findPosition(walletId, reconciliationId)
    return position
  }

  function reset() {
    discard()
    filters.value = {}
    pageRequest.value = createPageRequest<WalletEntryDirectionFilter>({ status: 'ALL' })
    pageResponse.value = createPageResponse()
    summary.value = null
  }

  return {
    filters,
    pageRequest,
    pageResponse,
    summary,
    loading,
    findAll,
    discardPage,
    countWith,
    findSummary,
    findEntry,
    findReconciliationBalance,
    reconcile,
    findReconciliations,
    findReconciliationPosition,
    reset,
  }
})
