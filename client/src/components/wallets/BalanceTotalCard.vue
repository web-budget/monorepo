<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { WalletBalancesView, WalletType } from '@/types'
import { typeKey } from '@/utils/typeLabels'
import { typeBands, type BalanceGroup } from '@/utils/walletBalances'

const props = defineProps<{ balances: WalletBalancesView | null; groups: BalanceGroup[] }>()

const { t } = useI18n()

const typeColors: Record<WalletType, string> = {
  BANK_ACCOUNT: 'bg-chart-1',
  INVESTMENT: 'bg-chart-2',
  PERSONAL: 'bg-chart-3',
}

const compartmentCount = computed(() =>
  props.groups
    .flatMap((group) => group.wallets)
    .reduce((sum, wallet) => sum + wallet.compartmentCount, 0),
)
const bands = computed(() =>
  typeBands(props.groups).map((band) => ({
    ...band,
    name: t(typeKey('balance', band.group.type)),
  })),
)
const bandsLabel = computed(() =>
  t('balance.type-split', {
    parts: bands.value.map((band) => `${band.name} ${Math.round(band.share)}%`).join(', '),
  }),
)
</script>

<template>
  <Card class="gap-4 p-5 max-md:px-3.5 max-md:py-4" data-slot="balance-hero">
    <template v-if="balances">
      <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div class="grid">
          <span class="text-muted-foreground text-sm">{{ $t('balance.total-general') }}</span>
          <CurrencyDisplay
            :value="balances.totalBalance"
            :signed="balances.totalBalance < 0"
            glued
            class="text-3xl font-semibold whitespace-nowrap max-md:text-[26px]"
            data-slot="balance-hero-total"
          />
        </div>
        <div class="flex flex-wrap gap-x-8 gap-y-2 max-md:basis-full">
          <div class="grid" data-slot="balance-hero-free">
            <span class="text-muted-foreground text-sm">{{ $t('balance.detail.free') }}</span>
            <CurrencyDisplay
              :value="balances.currentBalance"
              :signed="balances.currentBalance < 0"
              glued
              class="text-base font-medium whitespace-nowrap"
            />
          </div>
          <div class="grid" data-slot="balance-hero-compartments">
            <span class="text-muted-foreground text-sm">
              {{ $t('balance.compartment-count', { count: compartmentCount }, compartmentCount) }}
            </span>
            <CurrencyDisplay
              :value="balances.compartmentsBalance"
              class="text-base font-medium whitespace-nowrap"
            />
          </div>
        </div>
      </div>
      <div class="grid gap-2">
        <div
          class="bg-muted flex h-2.5 overflow-hidden rounded-sm"
          role="img"
          :aria-label="bandsLabel"
          data-slot="balance-types-bar"
        >
          <span
            v-for="band in bands"
            :key="band.group.type"
            :class="typeColors[band.group.type]"
            :style="{ width: `${band.share}%` }"
            :data-type="band.group.type"
          />
        </div>
        <div class="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs">
          <span
            v-for="band in bands"
            :key="band.group.type"
            class="inline-flex items-center gap-1.5 whitespace-nowrap"
            :data-legend="band.group.type"
          >
            <span
              aria-hidden="true"
              :class="['size-2 rounded-[1px]', typeColors[band.group.type]]"
            />
            {{ band.name }}
            <CurrencyDisplay
              :value="band.group.subtotal"
              :signed="band.group.subtotal < 0"
              glued
              class="text-foreground"
            />
          </span>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="grid gap-2" data-slot="balance-hero-skeleton">
        <Skeleton class="h-3 w-20" />
        <Skeleton class="h-[30px] w-[30%] max-md:w-[70%]" />
      </div>
      <Skeleton class="h-2.5 w-full" />
    </template>
  </Card>
</template>
