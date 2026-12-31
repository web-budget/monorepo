<script setup lang="ts">
import { Lock } from 'lucide-vue-next'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'

defineProps<{
  open: boolean
  title: string
  purchases: number
  value: number
  dueDate: string | null
  walletName: string | null
  loading: boolean
  messages: string[]
}>()

const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <ActionDialog
    :open="open"
    :title="title"
    :description="$t('credit-card-invoice.close.description')"
    description-hidden
    width="lg"
    :messages="messages"
    :confirm-label="$t('credit-card-invoice.close.confirm')"
    :confirm-icon="Lock"
    :loading="loading"
    @close="emit('close')"
    @confirm="emit('confirm')"
  >
    <StatementSummary>
      <StatementRow :label="$t('credit-card-invoice.close.purchases')">
        <span class="font-mono">{{ purchases }}</span>
      </StatementRow>
      <StatementRow :label="$t('credit-card-invoice.close.payment')">
        <CurrencyDisplay :value="value" :signed="value < 0" />
      </StatementRow>
      <StatementRow v-if="dueDate" :label="$t('credit-card-invoice.close.due-date')">
        <span class="font-mono"><DateTimeDisplay fix-time :value="dueDate" /></span>
      </StatementRow>
      <StatementRow v-if="walletName" :label="$t('credit-card-invoice.close.wallet')">
        {{ walletName }}
      </StatementRow>
    </StatementSummary>
  </ActionDialog>
</template>
