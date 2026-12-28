<script setup lang="ts">
import { FileUp, Plus } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { financialPeriodsApi } from '@/api/financialPeriods'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import ImportDestination from '@/components/imports/ImportDestination.vue'
import ImportStatusBadge from '@/components/imports/ImportStatusBadge.vue'
import BarFilter from '@/components/listing/BarFilter.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import ListState, { type ListStateKind } from '@/components/listing/ListState.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import { Button } from '@/components/ui/button'
import { useActiveCards } from '@/composables/useActiveCards'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useListFilters } from '@/composables/useListFilters'
import { useServerErrors } from '@/composables/useServerErrors'
import { useTabChange } from '@/composables/useTabChange'
import { IMPORT_FILTER_KEYS, sanitizeImportFilters, useImportsStore } from '@/stores/imports'
import type { FinancialPeriodListView, ImportListView } from '@/types'
import {
  destinationValue,
  IMPORT_STATUS_ORDER,
  importStatusesOf,
  importStatusText,
} from '@/utils/imports'
import { cardLabel } from '@/utils/invoices'
import { walletLabel } from '@/utils/walletLabel'

const OPTIONS_PAGE_SIZE = 100

const { t } = useI18n()
const router = useRouter()

const store = useImportsStore()
const { pageRequest, pageResponse, loading, filters, counts } = storeToRefs(store)

const loadErrors = useServerErrors()
const optionErrors = useServerErrors()
const activeCards = useActiveCards()
const activeWallets = useActiveWallets()

const periods = ref<FinancialPeriodListView[]>([])
const loadFailed = ref(false)
const initializing = ref(true)

const { writeRoute } = useListFilters({
  pageRequest,
  initialStatus: 'READY',
  statuses: ['READY'],
  sortFields: ['name', 'period', 'createdOn'],
  extra: { keys: IMPORT_FILTER_KEYS, values: filters, sanitize: sanitizeImportFilters },
  onExternalChange: reload,
})

const ready = optionErrors.run(async () => {
  const periodPage = await financialPeriodsApi.findAll({
    status: 'ALL',
    size: OPTIONS_PAGE_SIZE,
    sort: 'startingAt,desc',
  })
  periods.value = periodPage.content
  await Promise.all([activeCards.load(), activeWallets.load()])
})

const listed = useTabChange(
  () => filters.value.status ?? '',
  () => [
    pageRequest.value.filterText,
    ...IMPORT_FILTER_KEYS.filter((key) => key !== 'status').map((key) => filters.value[key] ?? ''),
  ],
)

async function loadCounts() {
  await ready
  listed.markCounted()
  await store.loadCounts()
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

onMounted(reload)

const statusCounts = computed(() =>
  counts.value === null
    ? undefined
    : {
        READY: counts.value.ready,
        PROCESSING: counts.value.processing,
        FAILED: counts.value.failed,
        SAVED: counts.value.saved,
        UNDONE: counts.value.undone,
      },
)
const statusChoices = computed(() =>
  IMPORT_STATUS_ORDER.map((status) => ({
    value: status,
    label: t(`imports.status-tabs.${status}`),
  })),
)
const selectedStatuses = computed(() => importStatusesOf(filters.value.status ?? ''))

const busy = computed(() => loading.value || initializing.value)
const narrowed = computed(
  () =>
    Boolean(filters.value.destination) ||
    Boolean(filters.value.period) ||
    Boolean(pageRequest.value.filterText),
)
const dirty = computed(() => Object.values(filters.value).some((value) => value !== ''))
const listState = computed<ListStateKind | 'table'>(() => {
  if (loadFailed.value) {
    return 'error'
  }
  if (busy.value || pageResponse.value.totalElements > 0) {
    return 'table'
  }
  return !narrowed.value && counts.value?.total === 0 ? 'empty' : 'no-result'
})

const destinationChoices = computed(() => [
  ...activeCards.cards.value.map((card) => ({
    value: destinationValue('CARD', card.id),
    label: cardLabel(card),
  })),
  ...activeWallets.wallets.value
    .filter((wallet) => wallet.type !== 'PERSONAL')
    .map((wallet) => ({
      value: destinationValue('WALLET', wallet.id),
      label: walletLabel(wallet),
    })),
])
const periodChoices = computed(() =>
  periods.value.map((period) => ({
    value: period.id,
    label:
      period.status === 'CLOSED' ? t('imports.filters.closed', { name: period.name }) : period.name,
  })),
)

const columns = computed(() => [
  {
    field: 'name',
    header: t('imports.columns.file'),
    sortable: true,
    mobile: 'title' as const,
    class: 'whitespace-normal',
  },
  {
    field: 'destination',
    header: t('imports.columns.destination'),
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'period',
    header: t('imports.columns.period'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  { field: 'lines', header: t('imports.columns.lines'), mobile: 'line' as const },
  {
    field: 'createdOn',
    header: t('imports.columns.sent-on'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'status',
    header: t('imports.columns.status'),
    mobile: 'value' as const,
  },
])

const listCopy = computed(() => {
  const copy = {
    emptyTitle: t('imports.list.empty-title'),
    emptyDescription: t('imports.list.empty-description'),
    errorDescription: t('imports.list.error-description'),
    noResultQuery: t('imports.list.no-result-query', { query: pageRequest.value.filterText }),
    noResultFilter: t('imports.list.no-result-filter'),
    noResultHint: t('imports.list.no-result-hint'),
    noResultAction: t('imports.list.no-result-action'),
  }
  const [status, other] = selectedStatuses.value
  if (narrowed.value || status === undefined || other !== undefined) {
    return copy
  }
  return {
    ...copy,
    noResultFilter: t(`imports.list.empty-tab.${status}`),
    noResultHint: '',
    noResultAction: t('imports.list.show-all'),
  }
})

function search() {
  pageRequest.value.current = 0
  return listed.onlyTabChanged() ? list() : reload()
}

function changeFilter(key: string, value: string) {
  filters.value = { ...filters.value, [key]: value }
  return search()
}

function showAll() {
  pageRequest.value.filterText = ''
  filters.value = { status: 'ALL' }
  return search()
}

function clearAll() {
  pageRequest.value.filterText = ''
  filters.value = {}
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

function create() {
  return router.push({ name: 'imports.create' })
}

function openDetail(item: { id: string }) {
  return router.push({ name: 'imports.detail', params: { id: item.id } })
}

function showsLines(item: ImportListView) {
  return item.status === 'READY' || item.status === 'SAVED' || item.status === 'UNDONE'
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader :title="$t('imports.title')" :description="$t('imports.list.description')">
      <template #actions>
        <Button type="button" @click="create()"><Plus />{{ $t('imports.actions.create') }}</Button>
      </template>
    </PageHeader>
    <div class="grid grid-cols-1 gap-4 *:min-w-0">
      <SearchControls
        v-model:filter="pageRequest.filterText"
        :searchable="false"
        :status="pageRequest.status"
        :status-options="[]"
        :dirty="dirty"
        @reset="clearAll()"
      >
        <BarFilter
          class="md:w-65"
          :label="$t('imports.filters.period')"
          :all-label="$t('imports.filters.all')"
          :search-placeholder="$t('imports.filters.search-period')"
          :options="periodChoices"
          :model-value="filters.period ?? ''"
          @update:model-value="(value) => changeFilter('period', value)"
        />
        <BarFilter
          class="md:w-65"
          :label="$t('imports.filters.destination')"
          :all-label="$t('imports.filters.all')"
          :search-placeholder="$t('imports.filters.search-destination')"
          :options="destinationChoices"
          :model-value="filters.destination ?? ''"
          @update:model-value="(value) => changeFilter('destination', value)"
        />
        <BarFilter
          multiple
          class="md:w-65"
          :label="$t('imports.filters.status')"
          :all-label="$t('search-control.feminine.all')"
          :options="statusChoices"
          :counts="statusCounts"
          :model-value="selectedStatuses"
          :default-value="['READY']"
          @update:model-value="(value) => changeFilter('status', importStatusText(value))"
        />
      </SearchControls>
      <ServerErrorAlert :messages="optionErrors.messages.value" />
      <ListState
        v-if="listState !== 'table'"
        :kind="listState"
        entity="imports"
        :icon="FileUp"
        :message="loadErrors.messages.value[0]"
        :query="pageRequest.filterText"
        :copy="listCopy"
        @create="create()"
        @clear="showAll()"
        @retry="reload()"
      />
      <ItemsTable
        v-else
        active-sort-icon-only
        :data="pageResponse.content"
        :total-elements="pageResponse.totalElements"
        :noun="$t('imports.list.noun', pageResponse.totalElements)"
        :columns="columns"
        :show-status="false"
        :marked-row="(item: ImportListView) => item.status === 'READY' || item.status === 'FAILED'"
        :loading="busy"
        :current-page="pageRequest.current"
        :page-size="pageRequest.size"
        :sorted-field="pageRequest.sortField"
        :sorted-order="pageRequest.direction"
        detail-route="imports.detail"
        @page-changed="onPageChange"
        @table-sorted="onTableSorted"
        @row-selected="({ data }) => openDetail(data)"
      >
        <template #cell-name="{ item }">
          <span class="[overflow-wrap:anywhere]">{{ item.fileName }}</span>
        </template>
        <template #cell-destination="{ item }"
          ><ImportDestination :source="item" truncate
        /></template>
        <template #cell-period="{ item }">{{ item.financialPeriod.name }}</template>
        <template #cell-lines="{ item }">
          <template v-if="showsLines(item)">
            <span class="font-mono tabular-nums">{{ item.lines }}</span>
            <span v-if="item.status === 'READY' && item.pending > 0" class="text-muted-foreground">
              · {{ $t('imports.list.pending', { count: item.pending }) }}
            </span>
          </template>
          <span v-else class="text-muted-foreground">—</span>
        </template>
        <template #cell-createdOn="{ item }">
          <DateTimeDisplay with-time :value="item.createdOn" class="font-mono tabular-nums" />
        </template>
        <template #cell-status="{ item }"><ImportStatusBadge :status="item.status" /></template>
      </ItemsTable>
    </div>
  </PageContainer>
</template>
