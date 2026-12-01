<script setup lang="ts">
import { ArrowLeftRight, ArrowUpFromLine, Coins, TriangleAlert } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { WalletBalanceView } from '@/types'
import { formatDayMonth, formatFullDate, uncoveredInvoices } from '@/utils/walletBalances'

const props = defineProps<{ wallet: WalletBalanceView | null }>()

const emit = defineEmits<{ close: []; withdraw: []; transfer: []; view: [] }>()

const { n } = useI18n()

const target = ref(props.wallet as WalletBalanceView)

watch(
  () => props.wallet,
  (value) => {
    if (value) {
      target.value = value
    }
  },
)

const invoices = computed(() => uncoveredInvoices(target.value))
const canWithdraw = computed(() => target.value.active && target.value.compartmentCount > 0)

function bare(value: number) {
  return n(value, 'currency').replace(/^R\$\s*/, '')
}
</script>

<template>
  <Dialog :open="wallet !== null" @update:open="emit('close')">
    <DialogContent class="sm:max-w-lg" data-slot="wallet-warnings">
      <DialogHeader>
        <DialogTitle>{{ $t('balance.warnings.title', { name: target.name }) }}</DialogTitle>
        <DialogDescription>
          {{
            $t('balance.warnings.free-balance', {
              amount:
                (target.currentBalance < 0 ? '−' : '') + bare(Math.abs(target.currentBalance)),
            })
          }}
        </DialogDescription>
      </DialogHeader>
      <ul class="divide-y rounded-md border">
        <li
          v-for="{ invoice, shortfall } in invoices"
          :key="invoice.id"
          class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 px-3 py-2.5 text-sm"
          data-slot="wallet-warning"
        >
          <TriangleAlert class="text-warn-icon row-span-2 size-[18px]" />
          <span class="font-medium">
            {{ $t('balance.warnings.uncovered', { date: formatDayMonth(invoice.dueDate) }) }}
          </span>
          <CurrencyDisplay :value="invoice.value" bare />
          <span class="text-muted-foreground col-span-2 text-xs">
            {{
              $t('balance.warnings.detail', {
                card: invoice.card.name,
                due: formatFullDate(invoice.dueDate),
                missing: bare(shortfall),
              })
            }}
          </span>
        </li>
      </ul>
      <DialogFooter>
        <Button type="button" variant="outline" :disabled="!canWithdraw" @click="emit('withdraw')">
          <ArrowUpFromLine />{{ $t('balance.actions.withdraw') }}
        </Button>
        <Button type="button" variant="outline" @click="emit('transfer')">
          <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
        </Button>
        <Button type="button" @click="emit('view')">
          <Coins />{{ $t('balance.warnings.view-wallet') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
