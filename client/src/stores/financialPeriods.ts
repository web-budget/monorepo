import { defineStore } from 'pinia'
import { ref } from 'vue'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { movementsApi } from '@/api/movements'
import { periodResultsApi } from '@/api/periodResults'
import { useCrudResource } from '@/composables/useCrudResource'
import { usePending } from '@/composables/usePending'
import { createPageRequest } from '@/utils/pageRequest'
import { nextPeriodDates } from '@/utils/periodDates'
import type {
  FinancialPeriodCreateForm,
  FinancialPeriodListView,
  FinancialPeriodResultView,
  FinancialPeriodCreationPreview,
  FinancialPeriodStatusFilter,
  MovementStatus,
  PeriodResultView,
  RecurringLaunchReport,
} from '@/types'

const EXPIRED_PAGE_SIZE = 100
const RESULTS_PAGE_SIZE = 100

function emptyReport(): RecurringLaunchReport {
  return { launched: [], skipped: [] }
}

function emptyPreview(): FinancialPeriodCreationPreview {
  return {
    recurringMovements: [],
    invoices: [],
    suggestedGoals: { revenues: null, expenses: null, periods: 0 },
  }
}

export const useFinancialPeriodsStore = defineStore('financialPeriods', () => {
  const recurringLaunch = ref<RecurringLaunchReport>(emptyReport())
  const creationPreview = ref<FinancialPeriodCreationPreview>(emptyPreview())
  const openedInvoices = ref(0)
  const extras = usePending()
  const loadClosed = extras.latestOnly()
  const loadLastClosed = extras.latestOnly()
  const loadPreview = extras.latestOnly()

  const resource = useCrudResource(
    {
      ...financialPeriodsApi,
      create: async (form: FinancialPeriodCreateForm) => {
        const invoices = creationPreview.value.invoices.length
        const creation = await extras.write(
          () => financialPeriodsApi.create(form),
          (created) => {
            recurringLaunch.value = created.recurringLaunch
            openedInvoices.value = invoices
          },
        )
        await findCreationPreview()
        return creation.id
      },
    },
    () => createPageRequest<FinancialPeriodStatusFilter>({ status: 'OPEN' }),
  )
  const results = ref<Record<string, PeriodResultView>>({})
  const lastClosedId = ref<string | null>(null)

  async function fetchClosedInformation(periods: FinancialPeriodListView[]) {
    const closed = periods.filter((period) => period.status === 'CLOSED')
    if (closed.length === 0) {
      return { results: {}, lastClosedId: null }
    }
    const endings = closed.map((period) => period.endingAt).sort()
    const [resultPage, lastClosedPage] = await Promise.all([
      periodResultsApi.findAll({
        from: endings[0],
        to: endings[endings.length - 1],
        size: RESULTS_PAGE_SIZE,
      }),
      financialPeriodsApi.findAll({ status: 'CLOSED', size: 1, sort: 'endingAt,desc' }),
    ])
    return {
      results: Object.fromEntries(
        resultPage.content.map((result) => [result.financialPeriod.id, result]),
      ),
      lastClosedId: lastClosedPage.content[0]?.id ?? null,
    }
  }

  async function loadClosedInformation(periods: FinancialPeriodListView[]) {
    await loadClosed(
      () => fetchClosedInformation(periods),
      (information) => {
        results.value = information.results
        lastClosedId.value = information.lastClosedId
      },
    )
  }

  async function findLastClosedId(): Promise<string | null> {
    const page = await loadLastClosed(
      () => financialPeriodsApi.findAll({ status: 'CLOSED', size: 1, sort: 'endingAt,desc' }),
      (found) => {
        lastClosedId.value = found.content[0]?.id ?? null
      },
    )
    return page.content[0]?.id ?? null
  }

  function close(id: string): Promise<FinancialPeriodResultView> {
    return resource.track(() => financialPeriodsApi.close(id))
  }

  function reopen(id: string): Promise<void> {
    return resource.track(() => financialPeriodsApi.reopen(id))
  }

  async function findCreationPreview() {
    await loadPreview(
      async () => {
        try {
          return await financialPeriodsApi.findCreationPreview()
        } catch {
          return emptyPreview()
        }
      },
      (preview) => {
        creationPreview.value = preview
      },
    )
  }

  function reset() {
    recurringLaunch.value = emptyReport()
    results.value = {}
    lastClosedId.value = null
    creationPreview.value = emptyPreview()
    openedInvoices.value = 0
    extras.discard()
    resource.reset()
  }

  async function findExpired() {
    const page = await financialPeriodsApi.findAll({ status: 'OPEN', size: EXPIRED_PAGE_SIZE })
    return page.content.filter((period) => period.expired)
  }

  async function findNextDates() {
    const page = await financialPeriodsApi.findAll({
      status: 'ALL',
      size: 1,
      sort: 'endingAt,desc',
    })
    return nextPeriodDates(page.content[0]?.endingAt ?? null, new Date())
  }

  async function findMovementCounts(financialPeriod: string) {
    const total = async (statuses?: MovementStatus[]) =>
      (await movementsApi.findAll({ financialPeriods: [financialPeriod], statuses, size: 1 })).page
        .totalElements
    const [launched, open, paid] = await Promise.all([total(), total(['OPEN']), total(['PAID'])])
    return { launched, open, paid }
  }

  return {
    financialPeriod: resource.current,
    recurringLaunch,
    results,
    lastClosedId,
    creationPreview,
    openedInvoices,
    pageRequest: resource.pageRequest,
    pageResponse: resource.pageResponse,
    loading: resource.loading,
    findAll: resource.findAll,
    counts: () => resource.counts(true),
    findOne: resource.findOne,
    create: resource.create,
    update: resource.update,
    remove: resource.remove,
    findResult: financialPeriodsApi.findResult,
    loadClosedInformation,
    findLastClosedId,
    close,
    reopen,
    findCreationPreview,
    findExpired,
    findNextDates,
    findMovementCounts,
    reset,
  }
})
