<script setup lang="ts">
import { CreditCard, FileUp, Plus } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import CloseInvoiceDialog from '@/components/invoices/CloseInvoiceDialog.vue'
import InvoiceRowActions from '@/components/invoices/InvoiceRowActions.vue'
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge.vue'
import BarFilter from '@/components/listing/BarFilter.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import TruncatedText from '@/components/listing/TruncatedText.vue'
import ListState, { type ListStateKind } from '@/components/listing/ListState.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import { Button } from '@/components/ui/button'
import { useCloseInvoice } from '@/composables/useCloseInvoice'
import { usePending } from '@/composables/usePending'
import { useListFilters } from '@/composables/useListFilters'
import { useServerErrors } from '@/composables/useServerErrors'
import { useTabChange } from '@/composables/useTabChange'
import { ALL_PERIODS, INVOICE_FILTER_KEYS, useInvoicesStore } from '@/stores/invoices'
import type { StatusCounts } from '@/utils/statusCounts'
import type {
  CardListView,
  FinancialPeriodListView,
  InvoiceStatusFilter,
  InvoiceView,
} from '@/types'
import { defaultPeriod } from '@/utils/movements'

const OPTIONS_PAGE_SIZE = 100

const { t } = useI18n()
const router = useRouter()

const store = useInvoicesStore()
const { pageRequest, pageResponse, loading, filters } = storeToRefs(store)

const loadErrors = useServerErrors()
const optionErrors = useServerErrors()

const periods = ref<FinancialPeriodListView[]>([])
const cards = ref<CardListView[]>([])
const counts = ref<StatusCounts<InvoiceStatusFilter>>({})
const loadFailed = ref(false)
const initializing = ref(true)

const statuses: InvoiceStatusFilter[] = ['ALL', 'OPEN', 'CLOSED', 'PAID']
const statusOptions = [
  { label: 'credit-card-invoice.options.open', value: 'OPEN' },
  { label: 'credit-card-invoice.options.closed', value: 'CLOSED' },
  { label: 'credit-card-invoice.options.paid', value: 'PAID' },
  { label: 'credit-card-invoice.options.all', value: 'ALL' },
]

const { writeRoute } = useListFilters({
  pageRequest,
  initialStatus: 'ALL',
  statuses,
  sortFields: ['name', 'period', 'value', 'status'],
  defaultSort: { sortField: 'name', direction: 'asc' },
  extra: { keys: INVOICE_FILTER_KEYS, values: filters },
  onExternalChange: reload,
})

const ready = optionErrors
  .run(async () => {
    const [periodPage, cardPage] = await Promise.all([
      financialPeriodsApi.findAll({
        status: 'ALL',
        size: OPTIONS_PAGE_SIZE,
        sort: 'startingAt,desc',
      }),
      financialCardsApi.findAll({ status: 'ACTIVE', size: OPTIONS_PAGE_SIZE, sort: 'name,asc' }),
    ])
    periods.value = periodPage.content
    cards.value = cardPage.content
  })
  .then(applyDefaultPeriod)

function applyDefaultPeriod() {
  const period = defaultPeriod(periods.value)
  if (filters.value.period === undefined && period) {
    filters.value = { ...filters.value, period: period.id }
  }
}

const listed = useTabChange(
  () => pageRequest.value.status,
  () => INVOICE_FILTER_KEYS.map((key) => filters.value[key] ?? ''),
)

const applyLatestCounts = usePending().latestOnly()

async function loadCounts() {
  await ready
  listed.markCounted()
  await applyLatestCounts(store.counts, (loaded) => {
    counts.value = loaded ?? {}
  })
}

async function list() {
  listed.markListed()
  await ready
  writeRoute()
  loadFailed.value = !(await loadErrors.run(store.findAll))
  initializing.value = false
}

function reload() {
  void loadCounts()
  return list()
}

const closing = useCloseInvoice(reload)

onMounted(reload)

const busy = computed(() => loading.value || initializing.value)
const dirty = computed(
  () =>
    Boolean(filters.value.card) ||
    Boolean(filters.value.period && filters.value.period !== ALL_PERIODS) ||
    pageRequest.value.status !== 'ALL',
)
const narrowed = computed(() => Boolean(filters.value.card) || pageRequest.value.status !== 'ALL')
const listState = computed<ListStateKind | 'table'>(() => {
  if (loadFailed.value) {
    return 'error'
  }
  if (busy.value || pageResponse.value.totalElements > 0) {
    return 'table'
  }
  return narrowed.value ? 'no-result' : 'empty'
})

const periodChoices = computed(() =>
  periods.value.map((period) => ({ value: period.id, label: period.name })),
)
const cardChoices = computed(() =>
  cards.value.map((card) => ({ value: card.id, label: card.name })),
)

const columns = computed(() => [
  {
    field: 'name',
    header: t('credit-card-invoice.table-columns.card'),
    sortable: true,
    mobile: 'title' as const,
  },
  {
    field: 'period',
    header: t('credit-card-invoice.table-columns.period'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'purchaseCount',
    header: t('credit-card-invoice.table-columns.purchases'),
    align: 'end' as const,
    mobile: 'line' as const,
  },
  {
    field: 'dueDate',
    header: t('credit-card-invoice.table-columns.due-date'),
    mobile: 'line' as const,
  },
  {
    field: 'value',
    header: t('credit-card-invoice.table-columns.value'),
    sortable: true,
    align: 'end' as const,
    mobile: 'value' as const,
  },
  {
    field: 'status',
    header: t('credit-card-invoice.table-columns.status'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
])

const listCopy = computed(() => ({
  emptyAction: t('credit-card-invoice.list.empty-action'),
  errorDescription: t('credit-card-invoice.list.error-description'),
  noResultFilter: t('credit-card-invoice.list.no-result-filter'),
  noResultHint: t('credit-card-invoice.list.no-result-hint'),
  noResultAction: t('credit-card-invoice.list.no-result-action'),
}))

function search() {
  pageRequest.value.current = 0
  return listed.onlyTabChanged() ? list() : reload()
}

function changeFilter(key: string, value: string) {
  filters.value = { ...filters.value, [key]: value }
  return search()
}

function changePeriod(value: string) {
  return changeFilter('period', value === '' ? ALL_PERIODS : value)
}

function selectStatus(status: string) {
  pageRequest.value.status = status as InvoiceStatusFilter
}

function clearFilters() {
  pageRequest.value.status = 'ALL'
  filters.value = { period: ALL_PERIODS }
  return search()
}

function onPageChange(event: { currentPage: number; pageSize: number }) {
  pageRequest.value.size = event.pageSize
  pageRequest.value.current = event.currentPage
  return list()
}

function onTableSorted(event: { sortField: string; sortOrder: 'asc' | 'desc' }) {
  pageRequest.value.sortField = event.sortField
  pageRequest.value.direction = event.sortOrder
  return list()
}

function createPurchase(invoice?: InvoiceView) {
  return router.push({
    name: 'purchases.create',
    query: invoice ? { card: invoice.card.id, period: invoice.financialPeriod.id } : undefined,
  })
}

function importInvoice(invoice?: InvoiceView) {
  return router.push({
    name: 'imports.create',
    query: invoice ? { card: invoice.card.id, period: invoice.financialPeriod.id } : undefined,
  })
}

function openDetail(invoice: { id: string }) {
  return router.push({ name: 'invoices.detail', params: { id: invoice.id } })
}

function createPeriod() {
  return router.push({ name: 'financial-periods.create' })
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader
      :title="$t('credit-card-invoice.title')"
      :description="$t('credit-card-invoice.list.description')"
    >
      <template #actions>
        <Button type="button" variant="outline" @click="importInvoice()">
          <FileUp />{{ $t('credit-card-invoice.actions.import') }}
        </Button>
        <Button type="button" @click="createPurchase()">
          <Plus />{{ $t('credit-card-invoice.actions.new-purchase') }}
        </Button>
      </template>
    </PageHeader>
    <div class="grid grid-cols-1 gap-4 *:min-w-0">
      <SearchControls
        v-model:filter="pageRequest.filterText"
        :searchable="false"
        :status="pageRequest.status"
        :status-options="statusOptions"
        default-status="ALL"
        :counts="counts"
        :dirty="dirty"
        @update:status="selectStatus"
        @on-filter-change="search()"
        @reset="clearFilters()"
      >
        <BarFilter
          class="md:w-65"
          :label="$t('credit-card-invoice.filters.period')"
          :all-label="$t('credit-card-invoice.filters.all-periods')"
          :search-placeholder="$t('credit-card-invoice.filters.search-period')"
          :options="periodChoices"
          :model-value="filters.period === ALL_PERIODS ? '' : (filters.period ?? '')"
          @update:model-value="changePeriod"
        />
        <BarFilter
          class="md:w-65"
          :label="$t('credit-card-invoice.filters.card')"
          :all-label="$t('search-control.feminine.all')"
          :search-placeholder="$t('credit-card-invoice.filters.search-card')"
          :options="cardChoices"
          :model-value="filters.card ?? ''"
          @update:model-value="(value) => changeFilter('card', value)"
        />
      </SearchControls>
      <ServerErrorAlert :messages="[...optionErrors.messages.value, ...closing.messages.value]" />
      <ListState
        v-if="listState !== 'table'"
        :kind="listState"
        entity="credit-card-invoice"
        :icon="CreditCard"
        :message="loadErrors.messages.value[0]"
        :copy="listCopy"
        outline-action
        @create="createPeriod()"
        @clear="clearFilters()"
        @retry="reload()"
      />
      <ItemsTable
        v-else
        active-sort-icon-only
        :data="pageResponse.content"
        :total-elements="pageResponse.totalElements"
        :noun="$t('credit-card-invoice.list.noun', pageResponse.totalElements)"
        :columns="columns"
        default-sort-field="name"
        :show-status="false"
        :marked-row="(invoice: InvoiceView) => invoice.status === 'CLOSED'"
        :loading="busy"
        :current-page="pageRequest.current"
        :page-size="pageRequest.size"
        :sorted-field="pageRequest.sortField"
        :sorted-order="pageRequest.direction"
        detail-route="invoices.detail"
        @page-changed="onPageChange"
        @table-sorted="onTableSorted"
        @row-selected="({ data }) => openDetail(data)"
      >
        <template #cell-name="{ item }">
          <span class="md:flex md:items-center md:gap-1">
            <TruncatedText primary>{{ `${item.card.name} ` }}</TruncatedText>
            <span class="text-muted-foreground shrink-0 font-mono text-xs"
              >••{{ item.card.lastFourDigits }}</span
            >
          </span>
        </template>
        <template #cell-period="{ item }">{{ item.financialPeriod.name }}</template>
        <template #cell-purchaseCount="{ item }">
          <span class="font-mono tabular-nums">{{ item.purchaseCount }}</span>
        </template>
        <template #cell-dueDate="{ item }">
          <span v-if="item.status === 'OPEN' || !item.dueDate" class="text-muted-foreground">
            {{ $t('credit-card-invoice.due-date-open') }}
          </span>
          <DateTimeDisplay v-else fix-time :value="item.dueDate" class="font-mono tabular-nums" />
        </template>
        <template #cell-value="{ item }"><CurrencyDisplay :value="item.value" bare /></template>
        <template #cell-status="{ item }"><InvoiceStatusBadge :status="item.status" /></template>
        <template #actions="{ item }">
          <InvoiceRowActions
            :open="item.status === 'OPEN'"
            :closable="item.purchaseCount > 0"
            @details="openDetail(item)"
            @purchase="createPurchase(item)"
            @import="importInvoice(item)"
            @close="closing.open(item)"
          />
        </template>
      </ItemsTable>
    </div>
  </PageContainer>
  <CloseInvoiceDialog
    v-bind="closing.dialog.value"
    @close="closing.cancel"
    @confirm="closing.confirm"
  />
</template>
