<script setup lang="ts">
import { ArrowDownLeft, ArrowUpRight } from 'lucide-vue-next'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import TruncatedText from '@/components/listing/TruncatedText.vue'
import type { ItemsTableColumn } from '@/components/listing/itemsTable'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
import InvoicePaymentBadge from '@/components/movements/InvoicePaymentBadge.vue'
import MovementStatusBadge from '@/components/movements/MovementStatusBadge.vue'
import { useClientPagination } from '@/composables/useClientPagination'
import type { PeriodUpcoming, PeriodUpcomingItem } from '@/types'
import { formatDayMonth, parseLocalDate } from '@/utils/localDate'

const props = defineProps<{ upcoming: PeriodUpcoming }>()

const emit = defineEmits<{ open: [item: PeriodUpcomingItem] }>()

const { t, locale } = useI18n()

const pagination = useClientPagination(() => props.upcoming.items)

watch(() => props.upcoming.items, pagination.reset)

const columns = computed<ItemsTableColumn[]>(() => [
  { field: 'dueDate', header: t('period-dashboard.upcoming.due-date'), mobile: 'line' },
  { field: 'name', header: t('period-dashboard.upcoming.movement'), mobile: 'title' },
  {
    field: 'period',
    header: t('period-dashboard.upcoming.period'),
    class: 'text-muted-foreground',
    mobile: 'hide',
  },
  {
    field: 'value',
    header: t('period-dashboard.upcoming.value'),
    align: 'end',
    mobile: 'value',
  },
  {
    field: 'situation',
    header: t('period-dashboard.upcoming.situation'),
    mobile: 'line',
    mobileLabel: false,
  },
])

function tone(item: PeriodUpcomingItem) {
  return item.type === 'INCOME' ? 'income' : 'expense'
}
</script>

<template>
  <ItemsTable
    data-slot="upcoming"
    focusable-rows
    :title="$t('period-dashboard.upcoming.title')"
    :show-status="false"
    :data="pagination.pageItems.value"
    :total-elements="upcoming.items.length"
    :noun="$t('period-dashboard.upcoming.noun', upcoming.items.length)"
    :columns="columns"
    :current-page="pagination.currentPage.value"
    :page-size="pagination.pageSize.value"
    :marked-row="(item) => item.overdue"
    :empty-message="$t('period-dashboard.upcoming.empty')"
    @page-changed="pagination.change"
    @row-selected="emit('open', $event.data)"
  >
    <template #header-actions>
      <dl class="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div class="flex items-baseline gap-2">
          <dt class="text-muted-foreground">{{ $t('period-dashboard.upcoming.to-receive') }}</dt>
          <dd class="m-0" data-slot="to-receive">
            <CurrencyDisplay :value="upcoming.toReceive" tone="income" />
          </dd>
        </div>
        <div class="flex items-baseline gap-2">
          <dt class="text-muted-foreground">{{ $t('period-dashboard.upcoming.to-pay') }}</dt>
          <dd class="m-0" data-slot="to-pay">
            <CurrencyDisplay :value="upcoming.toPay" tone="expense" />
          </dd>
        </div>
      </dl>
    </template>
    <template #cell-dueDate="{ item }">
      <span class="font-mono tabular-nums">{{
        formatDayMonth(parseLocalDate(item.dueDate), locale)
      }}</span>
    </template>
    <template #cell-name="{ item }">
      <span class="inline-flex min-w-0 flex-wrap items-center gap-2 md:flex md:flex-nowrap">
        <TruncatedText primary>{{ `${item.name} ` }}</TruncatedText>
        <InvoicePaymentBadge v-if="item.invoicePayment" />
        <EstimatedBadge v-if="item.estimated" />
      </span>
    </template>
    <template #cell-period="{ item }">{{ item.financialPeriod.name }}</template>
    <template #cell-value="{ item }">
      <span class="inline-flex items-center justify-end gap-1">
        <component
          :is="item.type === 'INCOME' ? ArrowDownLeft : ArrowUpRight"
          :class="['size-3.5', item.type === 'INCOME' ? 'text-income' : 'text-expense']"
        />
        <CurrencyDisplay :value="item.value" :tone="tone(item)" bare />
      </span>
    </template>
    <template #cell-situation="{ item }">
      <MovementStatusBadge status="OPEN" :overdue="item.overdue" :due-date="item.dueDate" />
    </template>
  </ItemsTable>
</template>
