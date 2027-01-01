<script setup lang="ts">
import { computed } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import StatementGroup from '@/components/common/StatementGroup.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'

interface StatementWallet {
  name: string
  balance: number | null
}

const props = defineProps<{
  title?: string
  from: StatementWallet | null
  to: StatementWallet | null
  value: number
}>()

const now = new Date()
const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19)

function describe(key: 'from' | 'to', wallet: StatementWallet | null, amount: number) {
  const before = wallet?.balance ?? null
  return {
    key,
    name: wallet?.name,
    before,
    amount,
    after: before === null ? null : before + amount,
  }
}

function isNegative(value: number | null) {
  return value !== null && value < 0
}

const sides = computed(() => [
  describe('from', props.from, -props.value || 0),
  describe('to', props.to, props.value),
])
</script>

<template>
  <StatementSummary
    :aria-label="title"
    :role="title ? 'complementary' : undefined"
    data-slot="transfer-statement"
  >
    <p
      v-if="title"
      class="text-muted-foreground flex items-center justify-between text-[11px] font-medium tracking-wider uppercase"
    >
      <span>{{ title }}</span>
      <DateTimeDisplay class="font-mono" :value="today" />
    </p>
    <StatementGroup
      v-for="side in sides"
      :key="side.key"
      :title="side.name ?? '---'"
      :data-side="side.key"
    >
      <StatementRow :label="$t('transfer.statement.before')">
        <CurrencyDisplay :value="side.before" :signed="isNegative(side.before)" glued />
      </StatementRow>
      <StatementRow
        :label="$t(side.key === 'from' ? 'transfer.statement.debit' : 'transfer.statement.credit')"
      >
        <CurrencyDisplay
          :value="Math.abs(side.amount)"
          :tone="side.key === 'from' ? 'expense' : 'income'"
        />
      </StatementRow>
      <StatementRow :label="$t('transfer.statement.after')" variant="total">
        <CurrencyDisplay :value="side.after" :signed="isNegative(side.after)" glued />
      </StatementRow>
    </StatementGroup>
  </StatementSummary>
</template>
