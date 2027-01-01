<script setup lang="ts">
import { Lock } from 'lucide-vue-next'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'
import type { FinancialPeriodResultView } from '@/types'

withDefaults(
  defineProps<{
    open: boolean
    name: string
    result: FinancialPeriodResultView | null
    loading: boolean
    messages?: string[]
  }>(),
  { messages: () => [] },
)

const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <ActionDialog
    :open="open"
    :title="$t('period-closing.close.title', { name })"
    :description="$t('period-closing.close.description')"
    description-hidden
    width="lg"
    :messages="messages"
    :confirm-label="$t('period-closing.close.confirm')"
    :confirm-icon="Lock"
    :loading="loading"
    @close="emit('close')"
    @confirm="emit('confirm')"
  >
    <StatementSummary v-if="result" data-slot="close-summary">
      <StatementRow :label="$t('financial-period.result.revenues')">
        <CurrencyDisplay :value="result.revenues" tone="income" />
      </StatementRow>
      <StatementRow :label="$t('financial-period.result.expenses')">
        <CurrencyDisplay :value="result.expenses" tone="expense" />
      </StatementRow>
      <StatementRow
        :label="$t('financial-period.result.result')"
        variant="total"
        :caption="$t('period-closing.close.result-legend')"
      >
        <CurrencyDisplay :value="result.result" :signed="result.result < 0" glued />
      </StatementRow>
    </StatementSummary>
  </ActionDialog>
</template>
