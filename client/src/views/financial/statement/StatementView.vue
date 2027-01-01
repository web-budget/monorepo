<script setup lang="ts">
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCheck,
  FileUp,
  ScrollText,
  Undo2,
} from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, type RouteLocationRaw } from 'vue-router'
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
import ListState from '@/components/listing/ListState.vue'
import MoneyRangeField from '@/components/listing/MoneyRangeField.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import OperationBadge from '@/components/statement/OperationBadge.vue'
import GiveBackDialog from '@/components/transfers/GiveBackDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useAdvancedFilters, withoutKeys } from '@/composables/useAdvancedFilters'
import { useCompact } from '@/composables/useCompact'
import { useGiveBack } from '@/composables/useGiveBack'
import { useListPage } from '@/composables/useListPage'
import { useMovementFilterOptions } from '@/composables/useMovementFilterOptions'
import { useReconciliation } from '@/composables/useReconciliation'
import { useServerErrors } from '@/composables/useServerErrors'
import {
  sanitizeStatementFilters,
  STATEMENT_ADVANCED_KEYS,
  STATEMENT_FILTER_KEYS,
  useStatementStore,
  WALLET_ENTRY_ORIGINS,
} from '@/stores/statement'
import { useTransfersStore } from '@/stores/transfers'
import { choicesByName } from '@/utils/choices'
import type { WalletEntryDirectionFilter, WalletEntryView } from '@/types'
import { dateRangeText, moneyRangeText } from '@/utils/filterRanges'
import { defaultStatementWallet, entryLabel } from '@/utils/statement'
import { walletLabel } from '@/utils/walletLabel'

const ADVANCED_CHIP_KEYS: Record<string, readonly string[]> = {
  date: ['from', 'to'],
  period: ['period'],
  origin: ['origin'],
  value: ['min', 'max'],
}

const { t, n } = useI18n()
const router = useRouter()
const compact = useCompact()

const store = useStatementStore()
const transfers = useTransfersStore()
const { pageRequest, pageResponse, loading, filters, summary } = storeToRefs(store)

const activeWallets = useActiveWallets()
const options = useMovementFilterOptions()
const giveBack = useGiveBack(reload)
const summaryErrors = useServerErrors()
const optionErrors = useServerErrors()
const actionErrors = useServerErrors()

const summaryFailed = ref(false)
store.discardPage()

const statuses: WalletEntryDirectionFilter[] = ['ALL', 'CREDIT', 'DEBIT']
const statusOptions = [
  { label: 'statement.options.credit', value: 'CREDIT' },
  { label: 'statement.options.debit', value: 'DEBIT' },
  { label: 'statement.options.all', value: 'ALL' },
]

const advancedOpen = ref(false)
const readingBalances = ref(true)

const ready = optionErrors.run(async () => {
  const balances = activeWallets
    .load('ALL')
    .then(applyDefaultWallet)
    .finally(() => {
      readingBalances.value = false
    })
  const answers = await Promise.allSettled([balances, options.loadPeriods()])
  const failed = answers.find((answer) => answer.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
})

function applyDefaultWallet() {
  if (filters.value.wallet !== undefined) {
    return
  }
  const wallet = defaultStatementWallet(activeWallets.wallets.value)
  if (wallet) {
    filters.value = { ...filters.value, wallet: wallet.id }
  }
}

let summarizedCut = ''
const outdatedBalances = ref(false)

function currentCut() {
  return JSON.stringify([pageRequest.value.status, pageRequest.value.filterText, filters.value])
}

async function summarize() {
  summarizedCut = currentCut()
  summaryFailed.value = !(await summaryErrors.run(store.findSummary))
  if (summaryFailed.value) {
    summarizedCut = ''
    summary.value = null
  }
}

const hasFilters = computed(() => STATEMENT_ADVANCED_KEYS.some((key) => filters.value[key]))

const { busy, loadFailed, listState, loadErrors, load, onPageChange, onTableSorted } = useListPage({
  pageRequest,
  pageResponse,
  loading,
  initialStatus: 'ALL',
  statuses,
  sortFields: ['name', 'createdOn', 'value', 'origin', 'direction'],
  extra: { keys: STATEMENT_FILTER_KEYS, values: filters, sanitize: sanitizeStatementFilters },
  applyDefaults: applyDefaultWallet,
  onExternalChange: reload,
  fetch: store.findAll,
  ready,
  skip: () => filters.value.wallet === undefined,
  turn: repage,
  emptyState: () => {
    const narrowed =
      hasFilters.value || pageRequest.value.filterText !== '' || pageRequest.value.status !== 'ALL'
    return narrowed ? 'no-result' : 'empty'
  },
})

async function rereadWallets() {
  if (outdatedBalances.value) {
    readingBalances.value = true
    await actionErrors.run(async () => {
      await activeWallets.load('ALL')
      outdatedBalances.value = false
    })
    readingBalances.value = false
  }
}

function reload() {
  return load(undefined, () => Promise.all([summarize(), rereadWallets()]))
}

function repage(): Promise<void> {
  return currentCut() === summarizedCut ? load(undefined, rereadWallets) : reload()
}

onMounted(reload)

const wallet = computed(() =>
  activeWallets.wallets.value.find((candidate) => candidate.id === filters.value.wallet),
)
const balance = computed(() =>
  outdatedBalances.value ? null : (wallet.value?.currentBalance ?? null),
)
const hasCompartments = computed(() => (wallet.value?.compartmentCount ?? 0) > 0)
const listCopy = computed(() => ({
  emptyTitle: t('statement.list.empty-title', { name: wallet.value?.name }),
  emptyDescription: t('statement.list.empty-description'),
  errorDescription: t('statement.list.error-description'),
  noResultQuery: t('statement.list.no-result-query', { query: pageRequest.value.filterText }),
  noResultFilter: t('statement.list.no-result-filter'),
  noResultHint: t('statement.list.no-result-hint'),
  noResultAction: t('statement.list.no-result-action'),
}))

const walletChoices = computed(() =>
  activeWallets.wallets.value.map((candidate) => ({
    value: candidate.id,
    label: candidate.active
      ? walletLabel(candidate)
      : `${walletLabel(candidate)} (${t('statement.inactive')})`,
  })),
)
const periodChoices = computed(() => choicesByName(options.periods.value))
const originChoices = computed(() =>
  WALLET_ENTRY_ORIGINS.map((origin) => ({ value: origin, label: t(`statement.origin.${origin}`) })),
)

const { rangeWords, applyAdvanced, countAdvanced, removeAdvanced, clearAll } = useAdvancedFilters({
  filters,
  advancedKeys: STATEMENT_ADVANCED_KEYS,
  chipKeys: ADVANCED_CHIP_KEYS,
  count: store.countWith,
  search,
  clear: () => {
    pageRequest.value.filterText = ''
    pageRequest.value.status = 'ALL'
    filters.value = withoutKeys(filters.value, STATEMENT_ADVANCED_KEYS)
  },
})

function labelOf(choices: { value: string; label: string }[], value: string) {
  return choices.find((choice) => choice.value === value)?.label ?? ''
}

const advancedChips = computed(() => {
  const { from, to, period, origin, min, max } = filters.value
  const dateText = dateRangeText(from, to, rangeWords.value)
  const valueText = moneyRangeText(min, max, (amount) => n(amount, 'currency'), rangeWords.value)
  return [
    ...(dateText === null
      ? []
      : [{ key: 'date', label: t('statement.filters.date'), value: dateText }]),
    ...(period
      ? [
          {
            key: 'period',
            label: t('statement.filters.period'),
            value: labelOf(periodChoices.value, period),
          },
        ]
      : []),
    ...(origin
      ? [
          {
            key: 'origin',
            label: t('statement.filters.origin'),
            value: labelOf(originChoices.value, origin),
          },
        ]
      : []),
    ...(valueText === null
      ? []
      : [{ key: 'value', label: t('statement.filters.value'), value: valueText }]),
  ]
})

const columns = computed(() => [
  {
    field: 'createdOn',
    header: t('statement.table-columns.created-on'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'origin',
    header: t('statement.table-columns.origin'),
    sortable: true,
    mobile: 'line' as const,
    mobileLabel: false,
  },
  {
    field: 'name',
    truncate: true,
    header: t('statement.table-columns.name'),
    sortable: true,
    class: 'max-w-[24rem] xl:[&>span]:min-w-24',
    mobile: 'title' as const,
  },
  {
    field: 'value',
    header: t('statement.table-columns.value'),
    sortable: true,
    align: 'end' as const,
    mobile: 'value' as const,
  },
  {
    field: 'previousBalance',
    header: t('statement.table-columns.previous-balance'),
    align: 'end' as const,
    mobile: 'line' as const,
  },
  {
    field: 'resultingBalance',
    header: t('statement.table-columns.resulting-balance'),
    align: 'end' as const,
    mobile: 'line' as const,
  },
  ...(compact.value
    ? [
        {
          field: 'reference',
          header: t('statement.open-origin-header'),
          mobile: 'line' as const,
          mobileLabel: false,
        },
      ]
    : []),
])

const REFERENCE_PATHS = { MOVEMENT: 'movements', TRANSFER: 'transfers' } as const

function originPath(entry: WalletEntryView): RouteLocationRaw | null {
  const reference = entry.reference
  if (!reference) {
    return null
  }
  if (reference.type === 'MOVEMENT' || reference.type === 'TRANSFER') {
    return `/financial/${REFERENCE_PATHS[reference.type]}/${reference.id}/detail`
  }
  const walletId = filters.value.wallet
  if (!walletId) {
    return null
  }
  if (reference.type === 'COMPARTMENT') {
    return {
      name: 'balances.compartments.detail',
      params: { id: walletId, compartmentId: reference.id },
      query: { movement: reference.movementId },
    }
  }
  return {
    name: 'balances.detail',
    params: { id: walletId },
    query: { reconciliation: reference.id },
  }
}

function isReconciled(entry: WalletEntryView) {
  return entry.reference?.type === 'RECONCILIATION'
}

function entryPath(entry: WalletEntryView) {
  const walletId = filters.value.wallet
  return walletId ? `/financial/statement/${walletId}/${entry.id}/detail` : null
}

function openEntry(entry: WalletEntryView) {
  const opensOrigin = entry.reference != null && !isReconciled(entry)
  const path = opensOrigin ? originPath(entry) : entryPath(entry)
  return path && router.push(path)
}

function canGiveBack(entry: WalletEntryView) {
  return entry.reference?.returnable === true
}

const hasRowActions = computed(
  () =>
    pageResponse.value.content.length === 0 ||
    pageResponse.value.content.some((entry) => canGiveBack(entry) || originPath(entry) !== null),
)

function startGiveBack(entry: WalletEntryView) {
  return actionErrors.run(async () => {
    giveBack.open(await transfers.findOne(entry.reference!.id))
  })
}

function search() {
  pageRequest.value.current = 0
  return reload()
}

function changeFilter(key: string, value: string) {
  filters.value = { ...filters.value, [key]: value }
  return search()
}

const reconciliation = useReconciliation(async () => {
  outdatedBalances.value = true
  readingBalances.value = true
  await reload()
})
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader
      :title="$t('statement.title')"
      :description="wallet ? $t('statement.description', { name: wallet.name }) : undefined"
    >
      <template #context>
        <ContextSelect
          :label="$t('statement.filters.wallet')"
          :options="walletChoices"
          :model-value="filters.wallet ?? ''"
          @update:model-value="(value: string) => changeFilter('wallet', value)"
        />
      </template>
      <template #actions>
        <Button as-child variant="outline">
          <RouterLink :to="{ name: 'imports.create', query: { wallet: wallet?.id ?? '' } }">
            <FileUp />{{ $t('statement.actions.import') }}
          </RouterLink>
        </Button>
        <Button
          type="button"
          variant="outline"
          :disabled="!wallet?.active || (balance === null && !readingBalances)"
          @click="reconciliation.open(wallet!)"
        >
          <CheckCheck />{{ $t('statement.actions.reconcile') }}
        </Button>
        <Button as-child variant="outline">
          <RouterLink :to="{ path: '/financial/transfers/create', query: { from: wallet?.id } }">
            <ArrowLeftRight />{{ $t('statement.actions.transfer') }}
          </RouterLink>
        </Button>
      </template>
    </PageHeader>
    <div class="grid grid-cols-1 gap-4 *:min-w-0">
      <div class="grid grid-cols-1 gap-3 md:grid-cols-3 *:min-w-0">
        <SummaryCard
          :label="hasCompartments ? $t('statement.free-balance') : $t('statement.balance')"
          :value="balance"
          :signed="balance !== null && balance < 0"
          glued
          data-slot="balance"
        >
          <template v-if="readingBalances" #value>
            <Skeleton class="inline-block h-5 w-32" data-slot="balance-loading" />
          </template>
          <template #note>
            <template v-if="hasCompartments && wallet">
              <template v-if="!outdatedBalances">
                {{ $t('statement.total-label') }}
                <CurrencyDisplay :value="wallet.totalBalance" :signed="wallet.totalBalance < 0" />
              </template>
            </template>
            <template v-else-if="summary?.lastEntryOn">
              {{ $t('statement.updated-on') }}
              <DateTimeDisplay with-time :value="summary.lastEntryOn" />
            </template>
          </template>
        </SummaryCard>
        <SummaryCard
          :label="$t('statement.credits')"
          :value="summaryFailed ? null : (summary?.credits.total ?? 0)"
          tone="income"
          glued
          :note="
            summaryFailed
              ? undefined
              : $t(
                  'statement.lines',
                  { count: summary?.credits.count ?? 0 },
                  summary?.credits.count ?? 0,
                )
          "
          data-slot="credits"
        />
        <SummaryCard
          :label="$t('statement.debits')"
          :value="summaryFailed ? null : (summary?.debits.total ?? 0)"
          tone="expense"
          glued
          :note="
            summaryFailed
              ? undefined
              : $t(
                  'statement.lines',
                  { count: summary?.debits.count ?? 0 },
                  summary?.debits.count ?? 0,
                )
          "
          data-slot="debits"
        />
      </div>
      <SearchControls
        v-model:status="pageRequest.status"
        v-model:filter="pageRequest.filterText"
        default-status="ALL"
        :placeholder="$t('statement.search.placeholder')"
        :status-options="statusOptions"
        :dirty="hasFilters"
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
          ...optionErrors.messages.value,
          ...actionErrors.messages.value,
          ...reconciliation.lateMessages.value,
          ...giveBack.lateMessages.value,
          ...(loadFailed ? [] : summaryErrors.messages.value),
        ]"
      />
      <ListState
        v-if="listState !== 'table'"
        :kind="listState"
        entity="statement"
        :icon="ScrollText"
        :query="pageRequest.filterText"
        :message="loadErrors.messages.value[0]"
        :copy="listCopy"
        @create="router.push({ name: 'movements.create' })"
        @clear="clearAll()"
        @retry="reload()"
      />
      <ItemsTable
        v-else
        active-sort-icon-only
        :data="pageResponse.content"
        :total-elements="pageResponse.totalElements"
        :noun="$t('statement.list.noun', pageResponse.totalElements)"
        :columns="columns"
        :show-status="false"
        focusable-rows
        class="[&_td]:px-2 [&_th]:px-2 [&_tr>:first-child]:pl-4 [&_tr>:last-child]:pr-4"
        :hide-actions="!hasRowActions"
        :marked-row="(entry: WalletEntryView) => entry.origin === 'REVERSAL'"
        :loading="busy"
        :current-page="pageRequest.current"
        :page-size="pageRequest.size"
        :sorted-field="pageRequest.sortField"
        :sorted-order="pageRequest.direction"
        @page-changed="onPageChange"
        @table-sorted="onTableSorted"
        @row-selected="({ data }) => openEntry(data)"
      >
        <template #cell-createdOn="{ item }">
          <DateTimeDisplay with-time class="font-mono tabular-nums" :value="item.createdOn" />
        </template>
        <template #cell-origin="{ item }">
          <OperationBadge :origin="item.origin" />
        </template>
        <template #cell-name="{ item }">
          {{ entryLabel(item, t) }}
        </template>
        <template #cell-value="{ item }">
          <span class="inline-flex items-center justify-end gap-1">
            <component
              :is="item.direction === 'CREDIT' ? ArrowDownLeft : ArrowUpRight"
              :class="['size-3.5', item.direction === 'CREDIT' ? 'text-income' : 'text-expense']"
            />
            <CurrencyDisplay
              :value="item.value"
              :tone="item.direction === 'CREDIT' ? 'income' : 'expense'"
              bare
            />
          </span>
        </template>
        <template #cell-previousBalance="{ item }">
          <CurrencyDisplay
            :value="item.previousBalance"
            :signed="item.previousBalance < 0"
            bare
            glued
          />
        </template>
        <template #cell-resultingBalance="{ item }">
          <CurrencyDisplay
            :value="item.resultingBalance"
            :signed="item.resultingBalance < 0"
            bare
            glued
          />
        </template>
        <template #cell-reference="{ item }">
          <RouterLink
            v-if="isReconciled(item) && originPath(item)"
            :to="originPath(item)!"
            :aria-label="$t('statement.open-reconciliation', { name: entryLabel(item, t) })"
            class="text-primary hover:text-foreground inline-flex items-center gap-0.5"
            @click.stop
          >
            <span>{{ $t('statement.view-reconciliation') }}</span>
            <ArrowUpRight class="size-3.5" />
          </RouterLink>
          <span v-else />
        </template>
        <template #actions="{ item }">
          <div :class="compact ? 'contents' : 'flex items-center justify-end gap-2'">
            <Button
              v-if="canGiveBack(item)"
              type="button"
              variant="outline"
              size="sm"
              @click="startGiveBack(item)"
            >
              <Undo2 />{{ $t('transfer.actions.give-back') }}
            </Button>
            <template v-if="!compact">
              <RouterLink
                v-if="originPath(item)"
                :to="originPath(item)!"
                :aria-label="
                  $t(
                    isReconciled(item) ? 'statement.open-reconciliation' : 'statement.open-origin',
                    { name: entryLabel(item, t) },
                  )
                "
                class="text-muted-foreground hover:text-foreground inline-flex"
                @click.stop
              >
                <ArrowUpRight class="size-4" />
              </RouterLink>
              <span v-else class="text-muted-foreground inline-flex w-4 justify-center">—</span>
            </template>
          </div>
        </template>
      </ItemsTable>
    </div>
    <AdvancedFiltersSheet
      v-model:open="advancedOpen"
      :applied="filters"
      :keys="STATEMENT_ADVANCED_KEYS"
      :current-count="pageResponse.totalElements"
      :count="countAdvanced"
      :view-label="(count: number) => $t('statement.filters.view', { count }, count)"
      @apply="applyAdvanced"
    >
      <template #default="{ draft, set }">
        <DateRangeField
          :label="$t('statement.filters.date')"
          :from="draft.from ?? ''"
          :until="draft.to ?? ''"
          @update:from="(value: string) => set('from', value)"
          @update:until="(value: string) => set('to', value)"
        />
        <FilterCombobox
          :label="$t('statement.filters.period')"
          :none-label="$t('statement.filters.all-periods')"
          :options="periodChoices"
          :search-placeholder="$t('statement.filters.search-period')"
          :empty-message="$t('statement.filters.empty-period')"
          :loading="options.loading.value"
          :model-value="draft.period ?? ''"
          @update:model-value="(value: string) => set('period', value)"
        />
        <FilterCombobox
          :label="$t('statement.filters.origin')"
          :none-label="$t('statement.filters.all-origins')"
          :options="originChoices"
          :search-placeholder="$t('statement.filters.search-origin')"
          :empty-message="$t('statement.filters.empty-origin')"
          :model-value="draft.origin ?? ''"
          @update:model-value="(value: string) => set('origin', value)"
        />
        <MoneyRangeField
          :label="$t('statement.filters.value')"
          :minimum="draft.min ?? ''"
          :maximum="draft.max ?? ''"
          @update:minimum="(value: string) => set('min', value)"
          @update:maximum="(value: string) => set('max', value)"
        />
      </template>
    </AdvancedFiltersSheet>
    <ReconcileDialog
      :wallet="reconciliation.target.value"
      :loading="reconciliation.loading.value"
      :messages="reconciliation.messages.value"
      :balance-change="reconciliation.balanceChange.value"
      @close="reconciliation.close()"
      @reconcile="reconciliation.reconcile"
    />
    <GiveBackDialog
      :transfer="giveBack.target.value"
      :loading="transfers.loading"
      :balance-of="activeWallets.balanceOf"
      :messages="giveBack.messages.value"
      @close="giveBack.close()"
      @confirm="giveBack.confirm"
    />
  </PageContainer>
</template>
