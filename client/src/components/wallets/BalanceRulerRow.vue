<script setup lang="ts">
import { TriangleAlert } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import BalanceRowActions from '@/components/wallets/BalanceRowActions.vue'
import { BALANCE_ROW_GRID } from '@/components/wallets/balanceRowLayout'
import { cn } from '@/lib/utils'
import type { WalletBalanceView } from '@/types'
import { balanceSplit, hasShortfall, rulerWidth } from '@/utils/walletBalances'

const props = defineProps<{ wallet: WalletBalanceView; largest: number }>()

const emit = defineEmits<{
  open: []
  warnings: []
  deposit: []
  withdraw: []
  reconcile: []
  statement: []
  transfer: []
}>()

const { t } = useI18n()

const width = computed(() => rulerWidth(props.wallet.totalBalance, props.largest))
const split = computed(() =>
  balanceSplit(props.wallet.currentBalance, props.wallet.compartmentsBalance),
)
const splitLabel = computed(() =>
  t('balance.detail.split', {
    free: Math.round(split.value.free),
    compartments: Math.round(split.value.compartments),
  }),
)
const shortfall = computed(() => hasShortfall(props.wallet))
</script>

<template>
  <div
    :class="
      cn(
        BALANCE_ROW_GRID,
        'hover:bg-muted/60 cursor-pointer border-b last:border-b-0',
        shortfall && 'shadow-[inset_3px_0_0_var(--highlight)]',
      )
    "
    :data-shortfall="shortfall || undefined"
    data-slot="balance-row"
    @click="emit('open')"
  >
    <div class="grid min-w-0 gap-px max-md:col-start-1 max-md:row-start-1">
      <span class="flex flex-wrap items-center gap-1.5 text-[15px] leading-5 font-semibold">
        <RouterLink
          :to="{ name: 'balances.detail', params: { id: wallet.id } }"
          class="underline-offset-3 hover:underline"
          @click.stop
        >
          {{ wallet.name }}
        </RouterLink>
        <StatusBadge v-if="!wallet.active" :active="false" feminine />
      </span>
      <span v-if="wallet.bank" class="text-muted-foreground text-xs leading-4">
        {{ wallet.bank }}
      </span>
    </div>
    <div class="grid min-w-0 gap-1.5 max-md:col-span-3 max-md:col-start-1 max-md:row-start-2">
      <div class="bg-muted h-2.5 overflow-hidden rounded-sm">
        <div
          class="flex h-full"
          role="img"
          :aria-label="splitLabel"
          :style="{ width: `${width}%` }"
          data-slot="balance-ruler"
        >
          <span class="bg-primary" :style="{ width: `${split.free}%` }" />
          <span class="bg-primary/35" :style="{ width: `${split.compartments}%` }" />
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs leading-4">
        <span class="inline-flex items-center gap-1" data-slot="balance-free">
          <span class="text-muted-foreground">{{ $t('balance.detail.free') }}</span>
          <CurrencyDisplay
            :value="wallet.currentBalance"
            :signed="wallet.currentBalance < 0"
            glued
          />
          <Button
            v-if="shortfall"
            type="button"
            variant="ghost"
            size="icon-xs"
            class="text-warn-icon"
            :aria-label="$t('balance.actions.warnings', { name: wallet.name })"
            @click.stop="emit('warnings')"
          >
            <TriangleAlert class="size-4" />
          </Button>
        </span>
        <span class="inline-flex items-center gap-1" data-slot="balance-compartments">
          <template v-if="wallet.compartmentCount > 0">
            <span class="text-muted-foreground">
              {{
                $t(
                  'balance.compartment-count',
                  { count: wallet.compartmentCount },
                  wallet.compartmentCount,
                )
              }}
            </span>
            <CurrencyDisplay :value="wallet.compartmentsBalance" />
          </template>
          <template v-else>
            <span class="text-muted-foreground">{{ $t('compartment.title') }}</span>
            <span class="font-mono">—</span>
          </template>
        </span>
      </div>
    </div>
    <CurrencyDisplay
      :value="wallet.totalBalance"
      :signed="wallet.totalBalance < 0"
      glued
      class="justify-self-end text-xl font-semibold whitespace-nowrap max-md:col-start-2 max-md:row-start-1 max-md:text-lg"
      data-slot="balance-total"
    />
    <div class="max-md:col-start-3 max-md:row-start-1" @click.stop>
      <BalanceRowActions
        :name="wallet.name"
        :active="wallet.active"
        :compartment-count="wallet.compartmentCount"
        @deposit="emit('deposit')"
        @withdraw="emit('withdraw')"
        @reconcile="emit('reconcile')"
        @statement="emit('statement')"
        @transfer="emit('transfer')"
      />
    </div>
  </div>
</template>
