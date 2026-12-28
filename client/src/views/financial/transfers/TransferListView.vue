<script setup lang="ts">
import { ArrowLeftRight, Plus, Undo2 } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import AdvancedFiltersButton from '@/components/listing/AdvancedFiltersButton.vue'
import AdvancedFiltersSheet from '@/components/listing/AdvancedFiltersSheet.vue'
import BarFilter from '@/components/listing/BarFilter.vue'
import DateRangeField from '@/components/listing/DateRangeField.vue'
import FilterChips from '@/components/listing/FilterChips.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import ListState, { type ListStateKind } from '@/components/listing/ListState.vue'
import MoneyRangeField from '@/components/listing/MoneyRangeField.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import GiveBackDialog from '@/components/transfers/GiveBackDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useGiveBack } from '@/composables/useGiveBack'
import { useListFilters } from '@/composables/useListFilters'
import { useServerErrors } from '@/composables/useServerErrors'
import {
  sanitizeTransferFilters,
  TRANSFER_ADVANCED_KEYS,
  TRANSFER_FILTER_KEYS,
  useTransfersStore,
} from '@/stores/transfers'
import { dateRangeText, moneyRangeText, type RangeWords } from '@/utils/filterRanges'
import type { ExtraQuery } from '@/utils/listQuery'
import { formatDayMonth } from '@/utils/localDate'
import { walletLabel } from '@/utils/walletLabel'

const ADVANCED_CHIP_KEYS = { value: ['minValue', 'maxValue'], date: ['from', 'to'] }

type AdvancedChipKey = keyof typeof ADVANCED_CHIP_KEYS

const { t, n, locale } = useI18n()
const router = useRouter()

const store = useTransfersStore()
const { pageRequest, pageResponse, loading, filters } = storeToRefs(store)

const activeWallets = useActiveWallets()
const loadErrors = useServerErrors()
const optionErrors = useServerErrors()
const giveBack = useGiveBack()

const loadFailed = ref(false)
const initializing = ref(true)
const advancedOpen = ref(false)

const { writeRoute } = useListFilters({
  pageRequest,
  initialStatus: 'ALL',
  statuses: ['ALL'],
  sortFields: ['createdOn', 'value', 'fromWallet', 'toWallet'],
  extra: { keys: TRANSFER_FILTER_KEYS, values: filters, sanitize: sanitizeTransferFilters },
  onExternalChange: reload,
})

const ready = optionErrors.run(() => activeWallets.load('ALL'))

async function reload() {
  await ready
  writeRoute()
  loadFailed.value = !(await loadErrors.run(store.findAll))
  initializing.value = false
}

onMounted(reload)

const busy = computed(() => loading.value || initializing.value)
const hasFilters = computed(() => TRANSFER_FILTER_KEYS.some((key) => filters.value[key]))
const listState = computed<ListStateKind | 'table'>(() => {
  if (loadFailed.value) {
    return 'error'
  }
  if (busy.value || pageResponse.value.totalElements > 0) {
    return 'table'
  }
  return hasFilters.value || pageRequest.value.filterText !== '' ? 'no-result' : 'empty'
})
const listCopy = computed(() => ({
  emptyTitle: t('transfer.list.empty-title'),
  emptyDescription: t('transfer.list.empty-description'),
  errorDescription: t('transfer.list.error-description'),
  noResultQuery: t('transfer.list.no-result-query', { query: pageRequest.value.filterText }),
  noResultFilter: t('transfer.list.no-result-filter'),
  noResultHint: t('transfer.list.no-result-hint'),
  noResultAction: t('transfer.list.no-result-action'),
}))

const walletChoices = computed(() =>
  activeWallets.wallets.value.map((wallet) => ({ value: wallet.id, label: walletLabel(wallet) })),
)

const rangeWords = computed<RangeWords>(() => ({
  between: t('advanced-filters.range.between'),
  startingAt: t('advanced-filters.range.starting-at'),
  upTo: t('advanced-filters.range.up-to'),
}))
const advancedChips = computed(() => {
  const valueText = moneyRangeText(
    filters.value.minValue,
    filters.value.maxValue,
    (amount) => n(amount, 'currency'),
    rangeWords.value,
  )
  const dateText = dateRangeText(filters.value.from, filters.value.to, rangeWords.value)
  return [
    ...(valueText === null
      ? []
      : [{ key: 'value', label: t('transfer.filters.value'), value: valueText }]),
    ...(dateText === null
      ? []
      : [{ key: 'date', label: t('transfer.filters.date'), value: dateText }]),
  ]
})

const columns = computed(() => [
  {
    field: 'createdOn',
    header: t('transfer.table-columns.created-on'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'fromWallet',
    truncate: true,
    header: t('transfer.table-columns.from'),
    sortable: true,
    mobile: 'title' as const,
  },
  {
    field: 'toWallet',
    truncate: true,
    header: t('transfer.table-columns.to'),
    sortable: true,
    mobile: 'hide' as const,
  },
  {
    field: 'value',
    header: t('transfer.table-columns.value'),
    sortable: true,
    align: 'end' as const,
    mobile: 'value' as const,
  },
  {
    field: 'description',
    truncate: true,
    header: t('transfer.table-columns.note'),
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'status',
    header: t('transfer.table-columns.status'),
    mobile: 'line' as const,
    mobileLabel: false,
  },
])

function search() {
  pageRequest.value.current = 0
  return reload()
}

function changeFilter(key: string, value: string) {
  filters.value = { ...filters.value, [key]: value }
  return search()
}

function withoutKeys(values: ExtraQuery, keys: readonly string[]): ExtraQuery {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)))
}

function applyAdvanced(draft: ExtraQuery) {
  filters.value = { ...withoutKeys(filters.value, TRANSFER_ADVANCED_KEYS), ...draft }
  return search()
}

function countAdvanced(draft: ExtraQuery) {
  return store.countWith({ ...withoutKeys(filters.value, TRANSFER_ADVANCED_KEYS), ...draft })
}

function removeAdvanced(key: string) {
  filters.value = withoutKeys(filters.value, ADVANCED_CHIP_KEYS[key as AdvancedChipKey])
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
  return reload()
}

function onTableSorted(event: { sortField: string; sortOrder: 'asc' | 'desc' }) {
  pageRequest.value.sortField = event.sortField
  pageRequest.value.direction = event.sortOrder
  return reload()
}

function openDetail(transfer: { id: string }) {
  return router.push({ name: 'transfers.detail', params: { id: transfer.id } })
}

function create() {
  return router.push({ name: 'transfers.create' })
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader :title="$t('transfer.title')" :description="$t('transfer.list.description')">
      <template #actions>
        <Button type="button" @click="create()"><Plus />{{ $t('form.create') }}</Button>
      </template>
    </PageHeader>
    <div class="grid grid-cols-1 gap-4 *:min-w-0">
      <SearchControls
        v-model:filter="pageRequest.filterText"
        :status="pageRequest.status"
        :placeholder="$t('transfer.search.placeholder')"
        :status-options="[]"
        :dirty="hasFilters"
        @on-filter-change="search()"
        @on-filter-reset="search()"
        @reset="clearAll()"
      >
        <template #filters>
          <BarFilter
            :label="$t('transfer.filters.origin')"
            :all-label="$t('search-control.feminine.all')"
            :search-placeholder="$t('transfer.filters.search-wallet')"
            :options="walletChoices"
            :model-value="filters.origin ?? ''"
            @update:model-value="(value) => changeFilter('origin', value)"
          />
          <BarFilter
            :label="$t('transfer.filters.destination')"
            :all-label="$t('search-control.feminine.all')"
            :search-placeholder="$t('transfer.filters.search-wallet')"
            :options="walletChoices"
            :model-value="filters.destination ?? ''"
            @update:model-value="(value) => changeFilter('destination', value)"
          />
        </template>
        <template #advanced>
          <AdvancedFiltersButton :count="advancedChips.length" @open="advancedOpen = true" />
        </template>
        <template #chips>
          <FilterChips
            :chips="advancedChips"
            @edit="advancedOpen = true"
            @remove="removeAdvanced"
          />
        </template>
      </SearchControls>
      <ServerErrorAlert :messages="optionErrors.messages.value" />
      <ListState
        v-if="listState !== 'table'"
        :kind="listState"
        entity="transfer"
        :icon="ArrowLeftRight"
        :query="pageRequest.filterText"
        :message="loadErrors.messages.value[0]"
        :copy="listCopy"
        @create="create()"
        @clear="clearAll()"
        @retry="reload()"
      />
      <ItemsTable
        v-else
        active-sort-icon-only
        :status-sortable="false"
        :data="pageResponse.content"
        :total-elements="pageResponse.totalElements"
        :noun="$t('transfer.list.noun', pageResponse.totalElements)"
        :columns="columns"
        :show-status="false"
        detail-route="transfers.detail"
        link-field="fromWallet"
        :loading="busy"
        :current-page="pageRequest.current"
        :page-size="pageRequest.size"
        :sorted-field="pageRequest.sortField"
        :sorted-order="pageRequest.direction"
        @page-changed="onPageChange"
        @table-sorted="onTableSorted"
        @row-selected="({ data }) => openDetail(data)"
      >
        <template #cell-createdOn="{ item }">
          <DateTimeDisplay with-time class="font-mono tabular-nums" :value="item.createdOn" />
        </template>
        <template #cell-fromWallet="{ item, compact }">
          <template v-if="compact">{{ item.fromWallet.name }} → {{ item.toWallet.name }}</template>
          <template v-else>{{ item.fromWallet.name }}</template>
        </template>
        <template #cell-toWallet="{ item }">{{ item.toWallet.name }}</template>
        <template #cell-value="{ item }">
          <CurrencyDisplay :value="item.value" bare />
        </template>
        <template #cell-description="{ item }">{{ item.description ?? '—' }}</template>
        <template #cell-status="{ item }">
          <Badge v-if="item.returnedBy" variant="neutral">
            <Undo2 />{{ $t('transfer.status.returned') }}
          </Badge>
          <Badge v-else-if="item.returnOf" variant="outline">
            {{
              $t('transfer.status.return-of', {
                date: formatDayMonth(new Date(item.returnOf!.createdOn), locale),
              })
            }}
          </Badge>
          <span v-else class="text-muted-foreground">—</span>
        </template>
        <template #actions="{ item }">
          <Button
            v-if="item.returnable"
            type="button"
            variant="outline"
            size="sm"
            @click="giveBack.open(item)"
          >
            <Undo2 />{{ $t('transfer.actions.give-back') }}
          </Button>
        </template>
      </ItemsTable>
    </div>
    <AdvancedFiltersSheet
      v-model:open="advancedOpen"
      :applied="filters"
      :keys="TRANSFER_ADVANCED_KEYS"
      :current-count="pageResponse.totalElements"
      :count="countAdvanced"
      :view-label="(count: number) => $t('transfer.filters.view', { count }, count)"
      @apply="applyAdvanced"
    >
      <template #default="{ draft, set }">
        <MoneyRangeField
          :label="$t('transfer.filters.value')"
          :minimum="draft.minValue ?? ''"
          :maximum="draft.maxValue ?? ''"
          @update:minimum="(value: string) => set('minValue', value)"
          @update:maximum="(value: string) => set('maxValue', value)"
        />
        <DateRangeField
          :label="$t('transfer.filters.date')"
          :from="draft.from ?? ''"
          :until="draft.to ?? ''"
          @update:from="(value: string) => set('from', value)"
          @update:until="(value: string) => set('to', value)"
        />
      </template>
    </AdvancedFiltersSheet>
    <GiveBackDialog
      :transfer="giveBack.target.value"
      :loading="loading"
      :balance-of="activeWallets.balanceOf"
      :messages="giveBack.messages.value"
      @close="giveBack.close()"
      @confirm="giveBack.confirm"
    />
  </PageContainer>
</template>
