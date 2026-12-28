<script setup lang="ts">
import { ArrowDownLeft, ArrowUpRight, Clock, Lock, Plus, ReceiptText } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import SummaryCard from '@/components/common/SummaryCard.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import FilterCombobox from '@/components/forms/FilterCombobox.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import AdvancedFiltersButton from '@/components/listing/AdvancedFiltersButton.vue'
import AdvancedFiltersSheet from '@/components/listing/AdvancedFiltersSheet.vue'
import ContextSelect from '@/components/listing/ContextSelect.vue'
import DateRangeField from '@/components/listing/DateRangeField.vue'
import FilterChips from '@/components/listing/FilterChips.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import TruncatedText from '@/components/listing/TruncatedText.vue'
import ListState from '@/components/listing/ListState.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import SegmentedFilter from '@/components/listing/SegmentedFilter.vue'
import SelectionBar from '@/components/listing/SelectionBar.vue'
import BatchPaymentDialog from '@/components/movements/BatchPaymentDialog.vue'
import MovementPickBox from '@/components/movements/MovementPickBox.vue'
import MovementRowActions from '@/components/movements/MovementRowActions.vue'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import UndoPaymentDialog from '@/components/movements/UndoPaymentDialog.vue'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
import InformValueDialog from '@/components/movements/InformValueDialog.vue'
import InvoicePaymentBadge from '@/components/movements/InvoicePaymentBadge.vue'
import MovementStatusBadge from '@/components/movements/MovementStatusBadge.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useCrudList } from '@/composables/useCrudList'
import { useActiveCards } from '@/composables/useActiveCards'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useBatchPayment } from '@/composables/useBatchPayment'
import { useMovementActions } from '@/composables/useMovementActions'
import { useMovementFilterOptions } from '@/composables/useMovementFilterOptions'
import { useMovementSelection } from '@/composables/useMovementSelection'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'
import {
  ALL_PERIODS,
  MOVEMENT_ADVANCED_KEYS,
  MOVEMENT_FILTER_KEYS,
  useMovementsStore,
} from '@/stores/movements'
import type { FinancialPeriodResultView, MovementListView } from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { dateRangeText, type RangeWords } from '@/utils/filterRanges'
import type { ExtraQuery } from '@/utils/listQuery'
import { parseLocalDate } from '@/utils/localDate'
import { defaultPeriod } from '@/utils/movements'
import { queryValue } from '@/utils/queryValue'
import { periodLabel } from '@/utils/periods'

const APPLIED_FILTER_KEYS = ['filter', 'status', ...MOVEMENT_FILTER_KEYS]

const ADVANCED_CHIP_KEYS: Record<string, readonly string[]> = {
  type: ['type'],
  costCenter: ['costCenter'],
  classification: ['classification'],
  due: ['dueFrom', 'dueTo'],
  overdue: ['overdue'],
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const store = useMovementsStore()
const periodsStore = useFinancialPeriodsStore()
const { pageRequest, pageResponse, loading, filters } = storeToRefs(store)

const filterOptions = useMovementFilterOptions()
const optionErrors = useServerErrors()
const resultErrors = useServerErrors()
const periodResult = ref<FinancialPeriodResultView>()

const statusOptions = [
  { label: 'movement.options.open', value: 'OPEN' },
  { label: 'movement.options.paid', value: 'PAID' },
  { label: 'movement.options.all', value: 'ALL' },
]

const advancedOpen = ref(false)

const defaultPeriodId = computed(() => defaultPeriod(filterOptions.periods.value)?.id)

const periodsRequest = filterOptions.loadPeriods()
void optionErrors.run(() =>
  Promise.all([
    periodsRequest,
    filterOptions.loadCostCenters(),
    filterOptions.loadClassifications(),
  ]),
)
const periodsReady = periodsRequest.catch(markHandled).then(applyDefaultPeriod)

function applyDefaultPeriod(): boolean {
  if (filters.value.period !== undefined || defaultPeriodId.value === undefined) {
    return false
  }
  filters.value = { ...filters.value, period: defaultPeriodId.value }
  void router.replace({ query: { ...route.query, period: defaultPeriodId.value } })
  return true
}

async function findAll() {
  await periodsReady
  await store.findAll()
}

const {
  messages,
  loadMessages,
  searchSummary,
  listState,
  busy,
  counts,
  search,
  reload,
  onPageChange,
  onTableSorted,
  changeToAdd,
  changeToUpdate,
  changeToDetail,
  remove,
} = useCrudList({
  routeName: 'movements',
  entity: 'movement',
  initialStatus: 'ALL',
  statuses: ['ALL', 'OPEN', 'PAID'],
  sortFields: ['name', 'dueDate', 'costCenter', 'value', 'status'],
  defaultSort: { sortField: 'dueDate', direction: 'asc' },
  pageRequest,
  pageResponse,
  loading,
  findAll,
  counts: store.counts,
  ready: periodsReady,
  remove: async (id: string) => {
    await store.remove(id)
    selection.remove(id)
  },
  extra: {
    keys: MOVEMENT_FILTER_KEYS,
    values: filters,
    sanitize: (values) => ({
      ...values,
      type: values.type === 'INCOME' || values.type === 'EXPENSE' ? values.type : '',
      overdue: values.overdue === 'true' ? 'true' : '',
    }),
  },
})

const activeWallets = useActiveWallets()
const activeCards = useActiveCards()
const walletErrors = useServerErrors()
async function reloadAfterPayment() {
  await Promise.all([reload().then(loadResult), activeWallets.load().catch(() => undefined)])
}

const actions = useMovementActions(reloadAfterPayment, (movement) => selection.informed(movement))

const selection = useMovementSelection(() => pageResponse.value.content)
const batch = useBatchPayment(async () => {
  selection.clear()
  await reloadAfterPayment()
})

watch(
  () => JSON.stringify(APPLIED_FILTER_KEYS.map((key) => queryValue(route.query[key]))),
  () => selection.clear(),
)

function removeFromBatch(id: string) {
  selection.remove(id)
  batch.dropRefusal(id)
}

onMounted(() =>
  walletErrors.run(async () => {
    await Promise.all([activeWallets.load(), activeCards.load()])
  }),
)

const selectedPeriod = computed(() =>
  filterOptions.periods.value.find((period) => period.id === filters.value.period),
)

const periodChoices = computed(() => [
  { value: ALL_PERIODS, label: t('movement.filters.all-periods') },
  ...filterOptions.periods.value.map((period) => ({
    value: period.id,
    label: periodLabel(t, period),
  })),
])

const costCenterChoices = computed(() =>
  filterOptions.costCenters.value.map((costCenter) => ({
    value: costCenter.id,
    label: costCenter.fullName,
  })),
)

function classificationChoicesOf(type: string | undefined) {
  return filterOptions.classifications.value
    .filter((classification) => !type || classification.type === type)
    .map((classification) => ({ value: classification.id, label: classification.name }))
}

const typeChoices = computed(() => [
  { value: '', label: t('movement.filters.all-types') },
  { value: 'INCOME', label: t('movement.filters.incomes') },
  { value: 'EXPENSE', label: t('movement.filters.expenses') },
])

const description = computed(() =>
  selectedPeriod.value
    ? t('movement.list.description', { period: selectedPeriod.value.name })
    : t('movement.list.description-all'),
)

const rangeWords = computed<RangeWords>(() => ({
  between: t('advanced-filters.range.between'),
  startingAt: t('advanced-filters.range.starting-at'),
  upTo: t('advanced-filters.range.up-to'),
}))

function labelOf(choices: { value: string; label: string }[], value: string) {
  return choices.find((choice) => choice.value === value)?.label ?? ''
}

const advancedChips = computed(() => {
  const { type, costCenter, classification, dueFrom, dueTo, overdue } = filters.value
  const dueText = dateRangeText(dueFrom, dueTo, rangeWords.value)
  return [
    ...(type
      ? [
          {
            key: 'type',
            label: t('movement.filters.type'),
            value: labelOf(typeChoices.value, type),
          },
        ]
      : []),
    ...(costCenter
      ? [
          {
            key: 'costCenter',
            label: t('movement.filters.cost-center'),
            value: labelOf(costCenterChoices.value, costCenter),
          },
        ]
      : []),
    ...(classification
      ? [
          {
            key: 'classification',
            label: t('movement.filters.classification'),
            value: labelOf(classificationChoicesOf(undefined), classification),
          },
        ]
      : []),
    ...(dueText === null ? [] : [{ key: 'due', label: t('movement.filters.due'), value: dueText }]),
    ...(overdue ? [{ key: 'overdue', label: t('movement.filters.overdue') }] : []),
  ]
})

const columns = computed(() => [
  {
    field: 'select',
    header: t('movement.selection.select-all'),
    mobile: 'hide' as const,
  },
  {
    field: 'status',
    header: t('movement.table-columns.status'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'name',
    header: t('movement.table-columns.name'),
    sortable: true,
    mobile: 'title' as const,
  },
  {
    field: 'value',
    header: t('movement.table-columns.value'),
    sortable: true,
    align: 'end' as const,
    mobile: 'value' as const,
  },
  {
    field: 'dueDate',
    header: t('movement.table-columns.due-date'),
    sortable: true,
    mobile: 'line' as const,
  },
  {
    field: 'costCenter',
    truncate: true,
    header: t('movement.table-columns.cost-center'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'classification',
    truncate: true,
    header: t('movement.table-columns.classification'),
    mobile: 'line' as const,
    mobileLabel: false,
  },
])

function withoutKeys(values: ExtraQuery, keys: readonly string[]): ExtraQuery {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)))
}

function changePeriod(value: string) {
  filters.value = { ...filters.value, period: value }
  return search()
}

function setType(draft: ExtraQuery, set: (key: string, value: string) => void, type: string) {
  set('type', type)
  const compatible = filterOptions.classifications.value.some(
    (classification) => classification.id === draft.classification && classification.type === type,
  )
  if (type !== '' && !compatible) {
    set('classification', '')
  }
}

function applyAdvanced(draft: ExtraQuery) {
  filters.value = { ...withoutKeys(filters.value, MOVEMENT_ADVANCED_KEYS), ...draft }
  return search()
}

function countAdvanced(draft: ExtraQuery) {
  return store.countWith({ ...withoutKeys(filters.value, MOVEMENT_ADVANCED_KEYS), ...draft })
}

function removeAdvanced(key: string) {
  filters.value = withoutKeys(filters.value, ADVANCED_CHIP_KEYS[key]!)
  return search()
}

function clearAll() {
  pageRequest.value.filterText = ''
  pageRequest.value.status = 'ALL'
  filters.value = withoutKeys(filters.value, MOVEMENT_ADVANCED_KEYS)
  return search()
}

const listCopy = computed(() => ({
  emptyTitle: selectedPeriod.value
    ? t('movement.list.empty-title', { period: selectedPeriod.value.name })
    : t('movement.list.empty-title-all'),
  emptyDescription: t('movement.list.empty-description'),
  errorDescription: t('movement.list.error-description'),
  noResultQuery: t('movement.list.no-result-query', { query: pageRequest.value.filterText }),
  noResultFilter: t('movement.list.no-result-filter'),
  noResultHint: t('movement.list.no-result-hint'),
  noResultAction: t('movement.list.no-result-action'),
}))

const loadLatestResult = usePending().latestOnly()

async function loadResult() {
  const period = filters.value.period
  periodResult.value = undefined
  await resultErrors.run(() =>
    loadLatestResult(
      async () =>
        period && period !== ALL_PERIODS ? await periodsStore.findResult(period) : undefined,
      (found) => {
        periodResult.value = found
      },
    ),
  )
}

watch(() => filters.value.period, loadResult)

onMounted(async () => {
  const defaulted = await periodsReady
  if (!defaulted) {
    await loadResult()
  }
})
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader :title="$t('movement.title')" :description="description">
      <template #context>
        <ContextSelect
          :label="$t('movement.filters.period')"
          :options="periodChoices"
          :model-value="filters.period ?? ''"
          @update:model-value="changePeriod"
        />
      </template>
      <template #actions>
        <Button type="button" @click="changeToAdd()"> <Plus />{{ $t('form.create') }} </Button>
      </template>
    </PageHeader>
    <div class="grid grid-cols-1 gap-4 *:min-w-0">
      <Alert v-if="selectedPeriod?.expired" variant="attention" data-slot="expired-notice">
        <Clock />
        <AlertTitle>
          {{
            $t('movement.expired-notice.title', {
              name: selectedPeriod.name,
              date: $d(parseLocalDate(selectedPeriod.endingAt), 'short'),
            })
          }}
        </AlertTitle>
        <AlertDescription class="grid gap-2">
          {{ $t('movement.expired-notice.description') }}
          <span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-slot="go-to-closing"
              @click="router.push({ name: 'closing', query: { period: selectedPeriod.id } })"
            >
              <Lock />{{ $t('movement.expired-notice.go-to-closing') }}
            </Button>
          </span>
        </AlertDescription>
      </Alert>
      <div
        v-if="periodResult"
        class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4 *:min-w-0"
        data-slot="summary"
      >
        <SummaryCard
          :label="$t('movement.summary.received')"
          :value="periodResult.revenues"
          tone="income"
          glued
          :note="$t('movement.summary.received-note')"
        />
        <SummaryCard
          :label="$t('movement.summary.to-pay')"
          :value="periodResult.toPay"
          tone="expense"
          glued
          data-slot="to-pay"
        >
          <template #note>
            <Badge v-if="periodResult.overdueExpenses > 0" variant="highlight" class="max-md:h-4">
              {{
                $t(
                  'movement.summary.overdue-count',
                  { count: periodResult.overdueExpenses },
                  periodResult.overdueExpenses,
                )
              }}
            </Badge>
            <template v-else>{{ $t('movement.summary.nothing-overdue') }}</template>
          </template>
        </SummaryCard>
        <SummaryCard
          :label="$t('movement.summary.paid')"
          :value="periodResult.expenses"
          tone="expense"
          glued
        >
          <template #note>
            <span data-slot="paid-note" class="whitespace-normal">
              <i18n-t
                v-if="periodResult.paidOnCard > 0"
                keypath="movement.summary.paid-note-on-card"
                scope="global"
              >
                <template #amount>
                  <CurrencyDisplay :value="periodResult.paidOnCard" />
                </template>
              </i18n-t>
              <template v-else>{{ $t('movement.summary.paid-note') }}</template>
            </span>
          </template>
        </SummaryCard>
        <SummaryCard
          :label="$t('movement.summary.result')"
          :value="periodResult.result"
          :signed="periodResult.result < 0"
          glued
          :note="$t('movement.summary.result-note')"
        />
      </div>
      <SearchControls
        v-model:status="pageRequest.status"
        v-model:filter="pageRequest.filterText"
        default-status="ALL"
        :placeholder="$t('movement.search.placeholder')"
        :status-options="statusOptions"
        :counts="counts"
        :dirty="advancedChips.length > 0"
        @on-filter-change="search()"
        @on-filter-reset="search()"
        @reset="clearAll()"
      >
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
      <ServerErrorAlert
        :messages="[
          ...messages,
          ...optionErrors.messages.value,
          ...resultErrors.messages.value,
          ...walletErrors.messages.value,
          ...actions.messages.value,
        ]"
      />
      <ListState
        v-if="listState !== 'table'"
        :kind="listState"
        entity="movement"
        :icon="ReceiptText"
        :query="pageRequest.filterText"
        :message="loadMessages[0]"
        :copy="listCopy"
        @create="changeToAdd()"
        @clear="clearAll()"
        @retry="reload()"
      />
      <ItemsTable
        active-sort-icon-only
        v-else
        :data="pageResponse.content"
        :total-elements="pageResponse.totalElements"
        :summary="searchSummary"
        :noun="$t('movement.list.noun', pageResponse.totalElements)"
        :columns="columns"
        default-sort-field="dueDate"
        :show-status="false"
        :marked-row="(item: MovementListView) => item.overdue"
        :picked-row="(item: MovementListView) => selection.isPicked(item.id)"
        :loading="busy"
        :current-page="pageRequest.current"
        :page-size="pageRequest.size"
        :sorted-field="pageRequest.sortField"
        :sorted-order="pageRequest.direction"
        detail-route="movements.detail"
        link-field="name"
        @page-changed="onPageChange"
        @table-sorted="onTableSorted"
        @row-selected="changeToDetail"
      >
        <template #header-select>
          <Checkbox
            :model-value="selection.headerState.value"
            :disabled="selection.eligible.value.length === 0"
            :aria-label="$t('movement.selection.select-all')"
            @update:model-value="selection.toggleAll()"
          />
        </template>
        <template #before-cards>
          <div
            class="text-muted-foreground border-border flex items-center gap-2.5 border-b px-3.5 py-2 text-xs"
            data-slot="select-all"
          >
            <Checkbox
              :model-value="selection.headerState.value"
              :disabled="selection.eligible.value.length === 0"
              :aria-label="$t('movement.selection.select-all')"
              @update:model-value="selection.toggleAll()"
            />
            {{ $t('movement.selection.select-all') }}
          </div>
        </template>
        <template #cell-select="{ item }">
          <MovementPickBox
            :movement="item"
            :picked="selection.isPicked(item.id)"
            @toggle="selection.toggle(item)"
          />
        </template>
        <template #before-title="{ item }">
          <MovementPickBox
            :movement="item"
            :picked="selection.isPicked(item.id)"
            class="mt-0.5"
            @toggle="selection.toggle(item)"
          />
        </template>
        <template #cell-name="{ item }">
          <span class="inline-flex flex-wrap items-center gap-2 md:flex md:flex-nowrap">
            <TruncatedText primary>{{ `${item.name} ` }}</TruncatedText>
            <InvoicePaymentBadge v-if="item.invoicePayment" />
            <EstimatedBadge v-if="item.estimated" />
          </span>
        </template>
        <template #cell-dueDate="{ item }">
          <DateTimeDisplay fix-time :value="item.dueDate" class="font-mono tabular-nums" />
        </template>
        <template #cell-costCenter="{ item }">{{ item.costCenter?.name }}</template>
        <template #cell-classification="{ item }">{{ item.classification?.name }}</template>
        <template #cell-value="{ item }">
          <span class="inline-flex items-center justify-end gap-1">
            <component
              :is="item.type === 'INCOME' ? ArrowDownLeft : ArrowUpRight"
              :class="['size-3.5', item.type === 'INCOME' ? 'text-income' : 'text-expense']"
            />
            <CurrencyDisplay
              :value="item.value"
              :tone="item.type === 'INCOME' ? 'income' : 'expense'"
              bare
            />
          </span>
        </template>
        <template #cell-status="{ item }">
          <MovementStatusBadge
            :status="item.status"
            :overdue="item.overdue"
            :due-date="item.dueDate"
            :on-card="item.paymentMethod === 'CARD'"
          />
        </template>
        <template #actions="{ item }">
          <MovementRowActions
            :status="item.status"
            :type="item.type"
            :period-open="item.financialPeriod.status === 'OPEN'"
            :editable="!item.importReimbursement"
            :estimated="item.estimated"
            @inform-value="actions.openInformValue(item)"
            @details="changeToDetail({ data: item, index: 0 })"
            @pay="actions.openPayWithSuggestion(item)"
            @edit="changeToUpdate(item.id)"
            @undo="actions.openUndo(item)"
            @remove="remove(item)"
          />
        </template>
      </ItemsTable>
      <SelectionBar
        v-if="selection.selectedMovements.value.length > 0"
        :expenses="selection.expenses.value"
        :incomes="selection.incomes.value"
        :total="selection.total.value"
        :loading="loading"
        @clear="selection.clear()"
        @pay="batch.openDialog()"
      />
    </div>
    <AdvancedFiltersSheet
      v-model:open="advancedOpen"
      :applied="filters"
      :keys="MOVEMENT_ADVANCED_KEYS"
      :current-count="pageResponse.totalElements"
      :count="countAdvanced"
      :view-label="(count: number) => $t('movement.filters.view', { count }, count)"
      @apply="applyAdvanced"
    >
      <template #default="{ draft, set }">
        <SegmentedFilter
          :label="$t('movement.filters.type')"
          :options="typeChoices"
          :model-value="draft.type ?? ''"
          @update:model-value="(value: string) => setType(draft, set, value)"
        />
        <FilterCombobox
          :label="$t('movement.filters.cost-center')"
          :none-label="$t('movement.filters.all-cost-centers')"
          :options="costCenterChoices"
          :search-placeholder="$t('cost-center.combobox.search')"
          :empty-message="$t('cost-center.combobox.empty')"
          :loading="filterOptions.loading.value"
          :model-value="draft.costCenter ?? ''"
          @update:model-value="(value: string) => set('costCenter', value)"
        />
        <FilterCombobox
          :label="$t('movement.filters.classification')"
          :none-label="$t('movement.filters.all-classifications')"
          :options="classificationChoicesOf(draft.type)"
          :search-placeholder="$t('classification.combobox.search')"
          :empty-message="$t('classification.combobox.empty')"
          :loading="filterOptions.loading.value"
          :model-value="draft.classification ?? ''"
          @update:model-value="(value: string) => set('classification', value)"
        />
        <DateRangeField
          :label="$t('movement.filters.due')"
          :from="draft.dueFrom ?? ''"
          :until="draft.dueTo ?? ''"
          @update:from="(value: string) => set('dueFrom', value)"
          @update:until="(value: string) => set('dueTo', value)"
        />
        <div class="flex h-9 items-center gap-2.5">
          <Switch
            id="movement-overdue"
            :model-value="draft.overdue === 'true'"
            @update:model-value="(value: boolean) => set('overdue', value ? 'true' : '')"
          />
          <Label for="movement-overdue">{{ $t('movement.filters.overdue') }}</Label>
        </div>
      </template>
    </AdvancedFiltersSheet>
    <UndoPaymentDialog
      :movement="actions.undoTarget.value"
      :loading="loading"
      :messages="actions.undoMessages.value"
      @close="actions.closeUndo()"
      @confirm="actions.undoPayment"
    />
    <InformValueDialog
      :movement="actions.informValueTarget.value"
      :loading="loading"
      :messages="actions.informValueMessages.value"
      @close="actions.closeInformValue()"
      @confirm="actions.informValue"
    />
    <PayMovementDialog
      :movement="actions.payTarget.value"
      :wallets="activeWallets.wallets.value"
      :cards="activeCards.cards.value"
      :loading="loading"
      :balance-of="activeWallets.balanceOf"
      :messages="actions.payMessages.value"
      @close="actions.closePay()"
      @pay="actions.pay"
    />
    <BatchPaymentDialog
      :open="batch.open.value"
      :movements="selection.selectedMovements.value"
      :wallets="activeWallets.wallets.value"
      :cards="activeCards.cards.value"
      :loading="loading"
      :balance-of="activeWallets.balanceOf"
      :messages="batch.messages.value"
      :refusals="batch.refusals.value"
      @close="batch.close()"
      @remove="removeFromBatch"
      @pay="batch.payAll"
    />
  </PageContainer>
</template>
