<script setup lang="ts">
import { CalendarClock } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SummaryCard from '@/components/common/SummaryCard.vue'
import ImportReimbursementBand from '@/components/imports/ImportReimbursementBand.vue'
import { Button } from '@/components/ui/button'
import type { ImportView } from '@/types'
import { parseLocalDate } from '@/utils/localDate'
import { formatBalance } from '@/utils/money'

const props = withDefaults(
  defineProps<{ item: ImportView; loading?: boolean; refused?: boolean; busy?: boolean }>(),
  { loading: false, refused: false, busy: false },
)

defineEmits<{
  showRecurring: []
  informReimbursement: []
  editReimbursement: []
  removeReimbursement: []
}>()

const { n, d, t } = useI18n()

const wallet = computed(() => props.item.target === 'WALLET')
const before = computed(() =>
  wallet.value ? props.item.warnings.ledgerBalance : (props.item.warnings.fileTotal ?? 0),
)
const differenceText = computed(() =>
  before.value == null ? null : formatBalance(n, props.item.warnings.afterSave - before.value),
)
const beforeNote = computed(() => {
  if (!wallet.value) {
    return t('imports.draft.totals.without-payment')
  }
  const { ledgerBalanceOn } = props.item
  return ledgerBalanceOn
    ? t('imports.draft.totals.ledger-on', { date: d(parseLocalDate(ledgerBalanceOn), 'short') })
    : ''
})
const compartments = computed(() => wallet.value && (props.item.wallet?.compartmentCount ?? 0) > 0)
const columns = computed(() => {
  const cards = 3 + Number(before.value != null) + Number(compartments.value)
  if (cards === 3) {
    return 'md:grid-cols-3'
  }
  return cards === 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-2 xl:grid-cols-5'
})
const unlinked = computed(() => props.item.warnings.unlinkedRecurring.length)
</script>

<template>
  <div class="grid gap-3" data-slot="draft-totals">
    <div class="grid grid-cols-1 gap-3 *:min-w-0" :class="columns">
      <SummaryCard
        :label="$t('imports.draft.totals.lines')"
        :note="$t('imports.draft.totals.ignored', item.totals.ignored)"
        data-slot="total-lines"
      >
        <template #value>{{ item.totals.lines }}</template>
      </SummaryCard>
      <SummaryCard
        :label="$t('imports.draft.totals.pending')"
        :note="item.totals.pending === 0 ? $t('imports.draft.all-resolved') : ''"
        data-slot="total-pending"
      >
        <template #value>{{ item.totals.pending }}</template>
      </SummaryCard>
      <SummaryCard
        v-if="before != null"
        :label="$t(wallet ? 'imports.draft.totals.ledger' : 'imports.draft.totals.file')"
        :value="before"
        :signed="before < 0"
        :note="beforeNote"
        data-slot="total-before"
      />
      <SummaryCard
        :label="
          $t(
            compartments
              ? 'imports.draft.totals.free-balance-after'
              : wallet
                ? 'imports.draft.totals.balance-after'
                : 'imports.draft.totals.invoice-after',
          )
        "
        :value="item.warnings.afterSave"
        :signed="item.warnings.afterSave < 0"
        data-slot="total-after"
      >
        <template v-if="differenceText !== null" #note>
          {{ $t('imports.draft.totals.difference', { value: differenceText }) }}
          <template v-if="!wallet && item.warnings.ignoredCredits !== 0">
            ·
            {{
              $t('imports.draft.totals.credits', {
                value: n(Math.abs(item.warnings.ignoredCredits), 'currency'),
              })
            }}
          </template>
        </template>
      </SummaryCard>
      <SummaryCard
        v-if="compartments"
        :label="$t('imports.draft.totals.total-after')"
        :value="item.warnings.totalAfterSave!"
        :signed="item.warnings.totalAfterSave! < 0"
        data-slot="total-after-compartments"
      />
    </div>
    <ImportReimbursementBand
      v-if="!wallet"
      editable
      :reimbursement="item.reimbursement"
      :loading="loading"
      :refused="refused"
      :busy="busy"
      @inform="$emit('informReimbursement')"
      @edit="$emit('editReimbursement')"
      @remove="$emit('removeReimbursement')"
    />
    <div
      v-if="unlinked > 0"
      class="border-highlight bg-highlight/35 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md border px-4 py-2 text-sm"
      role="status"
      data-slot="unlinked-recurring"
    >
      <span class="flex items-center gap-2.5 font-medium">
        <CalendarClock class="text-highlight-foreground size-4" />
        {{ $t('imports.draft.recurring.alert', unlinked) }}
      </span>
      <Button type="button" variant="outline" size="sm" @click="$emit('showRecurring')">
        {{ $t('imports.draft.recurring.show', unlinked) }}
      </Button>
    </div>
  </div>
</template>
