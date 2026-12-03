<script setup lang="ts">
import { ArrowUpRight, CheckCheck } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import type {
  ItemsTableColumn,
  ItemsTablePageEvent,
  ItemsTableRowEvent,
} from '@/components/listing/itemsTable'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import { Button } from '@/components/ui/button'
import type { ReconciliationView } from '@/types'
import { RECONCILIATION_ROW_PREFIX } from '@/utils/reconciliationHistory'

const props = defineProps<{
  walletId: string
  reconciliations: ReconciliationView[]
  total: number
  currentPage: number
  pageSize: number
  selectedId: string
  loading: boolean
  failed: boolean
  canReconcile: boolean
}>()

const emit = defineEmits<{
  pageChanged: [event: ItemsTablePageEvent]
  reconcile: []
  retry: []
}>()

const { t } = useI18n()
const router = useRouter()

const columns = computed<ItemsTableColumn[]>(() => [
  { field: 'createdOn', header: t('statement.table-columns.created-on'), mobile: 'title' },
  {
    field: 'informedBalance',
    header: t('wallet.reconcile.informed-balance'),
    align: 'end',
    mobile: 'line',
    mobileLabel: false,
  },
  {
    field: 'walletBalance',
    header: t('wallet.reconcile.wallet-balance'),
    align: 'end',
    mobile: 'line',
    mobileLabel: false,
  },
  { field: 'difference', header: t('wallet.reconcile.difference'), align: 'end', mobile: 'value' },
  {
    field: 'reason',
    header: t('wallet.reconcile.reason'),
    class: 'max-w-[22rem] truncate',
    mobile: 'hide',
  },
  {
    field: 'adjustment',
    header: t('wallet.history.adjustment'),
    mobile: 'line',
    mobileLabel: false,
  },
])

const errorMessage = computed(() =>
  props.failed && !props.loading && props.reconciliations.length === 0
    ? t('wallet.history.error')
    : undefined,
)

function adjustmentTarget(reconciliation: ReconciliationView) {
  return {
    name: 'statement.detail',
    params: { wallet: props.walletId, id: reconciliation.entryId },
  }
}

function rowId(reconciliation: ReconciliationView) {
  return `${RECONCILIATION_ROW_PREFIX}${reconciliation.id}`
}

function openAdjustment(event: ItemsTableRowEvent<ReconciliationView>) {
  return router.push(adjustmentTarget(event.data))
}
</script>

<template>
  <ItemsTable
    data-slot="reconciliation-history"
    :title="$t('wallet.history.title')"
    :show-status="false"
    :data="reconciliations"
    :total-elements="total"
    :noun="$t('wallet.history.noun', total)"
    :columns="columns"
    :loading="loading"
    :current-page="currentPage"
    :page-size="pageSize"
    :picked-row="(reconciliation) => reconciliation.id === selectedId"
    :row-id="rowId"
    :empty-message="$t('wallet.history.empty')"
    :error-message="errorMessage"
    @page-changed="emit('pageChanged', $event)"
    @row-selected="openAdjustment"
    @retry="emit('retry')"
  >
    <template #cell-createdOn="{ item, compact }">
      <DateTimeDisplay with-time class="font-mono tabular-nums" :value="item.createdOn" />
      <span v-if="compact" class="block text-sm font-normal">{{ item.reason }}</span>
    </template>
    <template #cell-informedBalance="{ item, compact }">
      <template v-if="compact">{{ $t('wallet.history.informed') }}: </template>
      <CurrencyDisplay
        :value="item.informedBalance"
        :signed="item.informedBalance < 0"
        bare
        glued
      />
    </template>
    <template #cell-walletBalance="{ item, compact }">
      <template v-if="compact">{{ $t('wallet.history.wallet') }}: </template>
      <CurrencyDisplay :value="item.walletBalance" :signed="item.walletBalance < 0" bare glued />
    </template>
    <template #cell-difference="{ item }">
      <CurrencyDisplay
        :value="item.difference"
        :tone="item.difference > 0 ? 'income' : undefined"
        :signed="item.difference < 0"
        bare
        glued
      />
    </template>
    <template #cell-reason="{ item }">
      <span :title="item.reason">{{ item.reason }}</span>
    </template>
    <template #cell-adjustment="{ item, compact }">
      <RouterLink
        v-if="compact"
        :to="adjustmentTarget(item)"
        class="text-primary inline-flex items-center gap-0.5"
        @click.stop
      >
        {{ $t('wallet.history.view-adjustment') }}<ArrowUpRight class="size-3.5" />
      </RouterLink>
      <RouterLink
        v-else
        :to="adjustmentTarget(item)"
        :aria-label="$t('wallet.history.open-adjustment')"
        :title="$t('wallet.history.open-adjustment')"
        class="text-muted-foreground hover:text-foreground inline-flex"
        @click.stop
      >
        <ArrowUpRight class="size-4" />
      </RouterLink>
    </template>
    <template v-if="canReconcile" #empty-action>
      <Button type="button" variant="outline" size="sm" @click="emit('reconcile')">
        <CheckCheck />{{ $t('wallet.actions.reconcile') }}
      </Button>
    </template>
  </ItemsTable>
</template>
