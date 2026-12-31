<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import MiniBars from '@/components/dashboards/MiniBars.vue'
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import type { ItemsTableColumn } from '@/components/listing/itemsTable'
import NameLine from '@/components/listing/NameLine.vue'
import type { PeriodCard } from '@/types'

const props = defineProps<{ cards: PeriodCard[] }>()

const emit = defineEmits<{ open: [card: PeriodCard] }>()

const { t } = useI18n()

const total = computed(() => props.cards.reduce((sum, card) => sum + card.purchases, 0))

const periodCount = computed(() =>
  props.cards.reduce((maximum, card) => Math.max(maximum, card.history.length), 0),
)

const columns = computed<ItemsTableColumn[]>(() => [
  { field: 'name', header: t('period-dashboard.cards.card'), mobile: 'title' },
  {
    field: 'invoiceStatus',
    header: t('period-dashboard.cards.invoice'),
    mobile: 'line',
    mobileLabel: false,
  },
  {
    field: 'purchases',
    header: t('period-dashboard.cards.value'),
    align: 'end',
    mobile: 'value',
  },
  {
    field: 'history',
    header: t('period-dashboard.cards.history', periodCount.value),
    mobile: 'line',
    mobileLabel: false,
    mobileClass: 'ml-auto',
  },
])

function bars(card: PeriodCard) {
  return card.history.map((entry) => ({
    label: entry.financialPeriod.name,
    value: entry.purchases,
  }))
}
</script>

<template>
  <ItemsTable
    data-slot="cards"
    focusable-rows
    hide-footer
    :title="$t('period-dashboard.cards.title')"
    :show-status="false"
    :data="cards"
    :total-elements="cards.length"
    :columns="columns"
    @row-selected="emit('open', $event.data)"
  >
    <template #header-actions>
      <span class="flex items-baseline gap-2 text-sm">
        <span class="text-muted-foreground">{{ $t('period-dashboard.cards.purchases') }}</span>
        <span data-slot="cards-total">
          <CurrencyDisplay :value="total" :signed="total < 0" tone="expense" />
        </span>
      </span>
    </template>
    <template #cell-name="{ item }">
      <NameLine class="md:gap-1">
        <template #name>{{ `${item.name} ` }}</template>
        <span class="text-muted-foreground shrink-0 font-mono">••{{ item.lastFourDigits }}</span>
      </NameLine>
    </template>
    <template #cell-invoiceStatus="{ item }">
      <InvoiceStatusBadge v-if="item.invoiceStatus !== null" :status="item.invoiceStatus" />
    </template>
    <template #cell-purchases="{ item }">
      <CurrencyDisplay :value="item.purchases" :signed="item.purchases < 0" tone="expense" bare />
    </template>
    <template #cell-history="{ item }">
      <MiniBars :bars="bars(item)" :description="`${item.name} ••${item.lastFourDigits}`" />
    </template>
  </ItemsTable>
</template>
