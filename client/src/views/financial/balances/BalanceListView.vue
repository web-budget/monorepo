<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { ArrowLeftRight, Coins, TriangleAlert, Wallet } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import type { ItemsTableSortEvent } from '@/components/listing/itemsTable'
import ListState from '@/components/listing/ListState.vue'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { TableCell, TableFooter, TableRow } from '@/components/ui/table'
import BalanceRowActions from '@/components/wallets/BalanceRowActions.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import WalletWarningsDialog from '@/components/wallets/WalletWarningsDialog.vue'
import { useCompartmentActions } from '@/composables/useCompartmentActions'
import { useReconciliation } from '@/composables/useReconciliation'
import { useServerErrors } from '@/composables/useServerErrors'
import { useAuthStore } from '@/stores/auth'
import { useCompartmentsStore } from '@/stores/compartments'
import type { CompartmentMovementDirection, WalletBalancesView, WalletBalanceView } from '@/types'
import { typeKey } from '@/utils/typeLabels'
import {
  BALANCE_SORT_FIELDS,
  hasShortfall,
  sortBalances,
  type BalanceSortField,
} from '@/utils/walletBalances'

const { t, n } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const compartmentsStore = useCompartmentsStore()
const compact = useMediaQuery('(max-width: 767px)')

const loadErrors = useServerErrors()
const actionErrors = useServerErrors()

const balances = ref<WalletBalancesView | null>(null)
const loading = ref(true)
const failed = ref(false)
const sortField = ref<BalanceSortField>('name')
const sortDirection = ref<'asc' | 'desc'>('asc')
const warningsTarget = ref<WalletBalanceView | null>(null)
const movementWallet = ref<WalletBalanceView | null>(null)

const rows = computed(() =>
  sortBalances(balances.value?.wallets ?? [], sortField.value, sortDirection.value),
)
const listState = computed(() => {
  if (failed.value) {
    return 'error'
  }
  return !loading.value && rows.value.length === 0 ? 'empty' : 'table'
})
const canRegister = computed(() => auth.hasRole('REGISTRATION'))

async function load() {
  loading.value = true
  failed.value = !(await loadErrors.run(async () => {
    balances.value = await walletBalancesApi.balances()
  }))
  loading.value = false
}

onMounted(load)

const actions = useCompartmentActions({
  walletId: () => movementWallet.value!.id,
  walletName: () => movementWallet.value!.name,
  reload: load,
})

const reconciliation = useReconciliation(load)

const listCopy = computed(() => ({
  emptyTitle: t('balance.list.empty-title'),
  emptyDescription: t('balance.list.empty-description'),
  emptyAction: t('balance.list.empty-action'),
  errorDescription: t('balance.list.error-description'),
}))

const columns = computed(() =>
  compact.value
    ? [
        { field: 'name', header: t('balance.table-columns.wallet'), mobile: 'title' as const },
        {
          field: 'totalBalance',
          header: t('balance.table-columns.total'),
          align: 'end' as const,
          mobile: 'value' as const,
        },
        {
          field: 'summary',
          header: t('balance.table-columns.free'),
          mobile: 'line' as const,
          mobileLabel: false,
        },
      ]
    : [
        { field: 'name', header: t('balance.table-columns.wallet'), sortable: true },
        {
          field: 'currentBalance',
          header: t('balance.table-columns.free'),
          sortable: true,
          align: 'end' as const,
        },
        {
          field: 'compartmentsBalance',
          header: t('balance.table-columns.compartments'),
          sortable: true,
          align: 'end' as const,
        },
        {
          field: 'totalBalance',
          header: t('balance.table-columns.total'),
          sortable: true,
          align: 'end' as const,
        },
        { field: 'lastReconciliation', header: t('balance.table-columns.last-reconciliation') },
      ],
)

function onTableSorted(event: ItemsTableSortEvent) {
  sortField.value = BALANCE_SORT_FIELDS.find((field) => field === event.sortField) ?? 'name'
  sortDirection.value = event.sortOrder
}

function bare(value: number) {
  return n(value, 'currency').replace(/^R\$\s*/, '')
}

function signedBare(value: number) {
  return value < 0 ? `−${bare(-value)}` : bare(value)
}

function summaryOf(wallet: WalletBalanceView) {
  return [
    t('balance.line.free', { amount: signedBare(wallet.currentBalance) }),
    ...(wallet.compartmentCount > 0
      ? [t('balance.line.compartments', { amount: bare(wallet.compartmentsBalance) })]
      : []),
    ...(wallet.active ? [] : [t('balance.inactive')]),
  ].join(' · ')
}

function openDetail(wallet: WalletBalanceView) {
  return router.push({ name: 'balances.detail', params: { id: wallet.id } })
}

function openStatement(wallet: WalletBalanceView) {
  return router.push({ name: 'statement', query: { wallet: wallet.id } })
}

function openTransfer(wallet?: WalletBalanceView) {
  return router.push({ name: 'transfers.create', query: wallet ? { from: wallet.id } : {} })
}

async function openMovement(direction: CompartmentMovementDirection, wallet: WalletBalanceView) {
  movementWallet.value = wallet
  if (await actionErrors.run(() => compartmentsStore.findAll(wallet.id))) {
    actions.openMovement(direction)
  }
}

function withdrawFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return wallet ? openMovement('WITHDRAWAL', wallet) : undefined
}

function transferFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return openTransfer(wallet ?? undefined)
}

function viewFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return wallet ? openDetail(wallet) : undefined
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader :title="$t('balance.title')" :description="$t('balance.description')">
      <template #actions>
        <Button type="button" variant="outline" @click="openTransfer()">
          <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
        </Button>
      </template>
    </PageHeader>
    <ServerErrorAlert :messages="actionErrors.messages.value" />
    <ListState
      v-if="listState !== 'table'"
      :kind="listState"
      entity="balance"
      :icon="Coins"
      :action-icon="Wallet"
      outline-action
      :creatable="canRegister"
      :copy="listCopy"
      @create="router.push({ name: 'wallets' })"
      @retry="load()"
    />
    <ItemsTable
      v-else
      active-sort-icon-only
      hide-footer
      :show-status="false"
      :data="rows"
      :total-elements="rows.length"
      :columns="columns"
      :loading="loading"
      :sorted-field="sortField"
      :sorted-order="sortDirection"
      default-sort-field="name"
      detail-route="balances.detail"
      :marked-row="hasShortfall"
      @table-sorted="onTableSorted"
      @row-selected="openDetail($event.data)"
    >
      <template #cell-name="{ item, compact: compactCell }">
        <span v-if="compactCell">{{ item.name }}</span>
        <span v-else class="grid gap-px">
          <span>
            {{ item.name }}
            <StatusBadge v-if="!item.active" :active="false" feminine class="ml-1.5 align-middle" />
          </span>
          <span class="text-muted-foreground text-xs font-normal">
            {{ $t(typeKey('wallet', item.type)) }}{{ item.bank ? ` · ${item.bank}` : '' }}
          </span>
        </span>
      </template>
      <template #cell-currentBalance="{ item }">
        <span class="inline-flex items-center justify-end gap-1.5">
          <Button
            v-if="hasShortfall(item)"
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-warn-icon"
            :aria-label="$t('balance.actions.warnings', { name: item.name })"
            @click.stop="warningsTarget = item"
          >
            <TriangleAlert class="size-[18px]" />
          </Button>
          <CurrencyDisplay
            :value="item.currentBalance"
            :signed="item.currentBalance < 0"
            bare
            glued
          />
        </span>
      </template>
      <template #cell-compartmentsBalance="{ item }">
        <template v-if="item.compartmentCount > 0">
          <CurrencyDisplay :value="item.compartmentsBalance" bare />
          <span class="text-muted-foreground block text-xs">
            {{
              $t(
                'balance.compartment-count',
                { count: item.compartmentCount },
                item.compartmentCount,
              )
            }}
          </span>
        </template>
        <span v-else class="text-muted-foreground">—</span>
      </template>
      <template #cell-totalBalance="{ item }">
        <span class="inline-flex items-center justify-end gap-1.5">
          <Button
            v-if="compact && hasShortfall(item)"
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-warn-icon"
            :aria-label="$t('balance.actions.warnings', { name: item.name })"
            @click.stop="warningsTarget = item"
          >
            <TriangleAlert class="size-[18px]" />
          </Button>
          <CurrencyDisplay :value="item.totalBalance" :signed="item.totalBalance < 0" bare glued />
        </span>
      </template>
      <template #cell-lastReconciliation="{ item }">
        <DateTimeDisplay
          v-if="item.lastReconciliation"
          :value="item.lastReconciliation.createdOn"
          class="text-muted-foreground font-mono tabular-nums"
        />
        <span v-else class="text-muted-foreground">—</span>
      </template>
      <template #cell-summary="{ item }">{{ summaryOf(item) }}</template>
      <template #actions="{ item }">
        <BalanceRowActions
          :name="item.name"
          :active="item.active"
          :compartment-count="item.compartmentCount"
          @deposit="openMovement('DEPOSIT', item)"
          @withdraw="openMovement('WITHDRAWAL', item)"
          @reconcile="reconciliation.open(item)"
          @statement="openStatement(item)"
          @transfer="openTransfer(item)"
        />
      </template>
      <template v-if="balances" #table-footer>
        <TableFooter class="bg-muted font-semibold" data-slot="balance-total">
          <TableRow class="hover:bg-muted">
            <TableCell>{{ $t('balance.total-general') }}</TableCell>
            <TableCell class="text-right">
              <CurrencyDisplay
                :value="balances.currentBalance"
                :signed="balances.currentBalance < 0"
                bare
                glued
              />
            </TableCell>
            <TableCell class="text-right">
              <CurrencyDisplay :value="balances.compartmentsBalance" bare />
            </TableCell>
            <TableCell class="text-right">
              <CurrencyDisplay
                :value="balances.totalBalance"
                :signed="balances.totalBalance < 0"
                bare
                glued
              />
            </TableCell>
            <TableCell />
            <TableCell />
          </TableRow>
        </TableFooter>
      </template>
      <template v-if="balances" #after-cards>
        <div class="bg-muted grid gap-1 px-3.5 py-3 font-semibold" data-slot="balance-total">
          <div class="flex items-start justify-between gap-3">
            <span>{{ $t('balance.total-general') }}</span>
            <CurrencyDisplay
              :value="balances.totalBalance"
              :signed="balances.totalBalance < 0"
              bare
              glued
            />
          </div>
          <div class="text-muted-foreground text-xs font-normal">
            {{ $t('balance.line.free', { amount: signedBare(balances.currentBalance) }) }}
            ·
            {{ $t('balance.line.compartments', { amount: bare(balances.compartmentsBalance) }) }}
          </div>
        </div>
      </template>
    </ItemsTable>
    <WalletWarningsDialog
      :wallet="warningsTarget"
      @close="warningsTarget = null"
      @withdraw="withdrawFromWarnings()"
      @transfer="transferFromWarnings()"
      @view="viewFromWarnings()"
    />
    <CompartmentMovementDialog
      :request="actions.movementRequest.value"
      :wallet-name="movementWallet?.name ?? ''"
      :free-balance="movementWallet?.currentBalance ?? 0"
      :compartments="compartmentsStore.compartments"
      :loading="compartmentsStore.loading"
      :messages="actions.movementErrors.generalMessages.value"
      :field-errors="actions.movementErrors.fieldMessages.value"
      @close="actions.closeMovement()"
      @move="actions.move"
    />
    <ReconcileDialog
      :wallet="reconciliation.target.value"
      :loading="reconciliation.loading.value"
      :messages="reconciliation.messages.value"
      :balance-change="reconciliation.balanceChange.value"
      @close="reconciliation.close()"
      @reconcile="reconciliation.reconcile"
    />
  </PageContainer>
</template>
