<script setup lang="ts">
import { ChevronDown, Search } from 'lucide-vue-next'
import { computed } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import PurchaseInstallmentBadge from '@/components/invoices/PurchaseInstallmentBadge.vue'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'
import { Button } from '@/components/ui/button'
import { TableCell, TableHead, TableRow } from '@/components/ui/table'
import { useCompact } from '@/composables/useCompact'
import type { CardPurchaseListView } from '@/types'
import { purchaseDisplayName } from '@/utils/invoices'
import type { PurchaseDimension, PurchaseGroup } from '@/utils/invoicePurchases'

const props = defineProps<{
  groups: PurchaseGroup[]
  dimension: PurchaseDimension
  expanded: string[]
  searchText: string
}>()

const emit = defineEmits<{
  toggleGroup: [id: string]
  openPurchase: [purchase: CardPurchaseListView]
  clear: []
}>()

const compact = useCompact()

const remainingDimension = computed<PurchaseDimension>(() =>
  props.dimension === 'costCenter' ? 'classification' : 'costCenter',
)

const remainingHeader = computed(() =>
  remainingDimension.value === 'costCenter' ? 'cost-center' : 'classification',
)

function isOpen(group: PurchaseGroup) {
  return props.expanded.includes(group.id)
}
</script>

<template>
  <ListStateCompact
    v-if="groups.length === 0"
    data-slot="no-result"
    :icon="Search"
    :title="$t('credit-card-invoice.detail.no-result')"
    :message="
      searchText
        ? $t('credit-card-invoice.detail.no-result-query', { query: searchText })
        : $t('credit-card-invoice.detail.no-result-filters')
    "
  >
    <Button type="button" variant="outline" size="sm" @click="emit('clear')">
      {{ $t('credit-card-invoice.list.no-result-action') }}
    </Button>
  </ListStateCompact>
  <table v-else-if="!compact" class="w-full border-separate border-spacing-0 text-sm">
    <thead>
      <tr>
        <TableHead class="bg-card sticky top-14 z-10 border-b">
          {{ $t('credit-card-invoice.purchases.date') }}
        </TableHead>
        <TableHead class="bg-card sticky top-14 z-10 border-b">
          {{ $t('credit-card-invoice.purchases.name') }}
        </TableHead>
        <TableHead class="bg-card sticky top-14 z-10 border-b">
          {{ $t(`credit-card-invoice.purchases.${remainingHeader}`) }}
        </TableHead>
        <TableHead class="bg-card sticky top-14 z-10 border-b text-right">
          {{ $t('credit-card-invoice.purchases.value') }}
        </TableHead>
      </tr>
    </thead>
    <tbody>
      <template v-for="group in groups" :key="group.id">
        <TableRow
          data-slot="purchase-group"
          class="bg-muted hover:bg-muted cursor-pointer font-semibold"
          @click="emit('toggleGroup', group.id)"
        >
          <TableCell colspan="3" class="bg-muted h-11 border-b">
            <button
              type="button"
              class="inline-flex items-center gap-2 font-semibold"
              :aria-expanded="isOpen(group)"
            >
              <ChevronDown
                class="size-4 transition-transform"
                :class="!isOpen(group) && '-rotate-90'"
              />
              {{ group.name }}
              <span class="text-muted-foreground text-[13px] font-normal">
                {{ $t('credit-card-invoice.detail.purchase-count', group.count) }}
              </span>
            </button>
          </TableCell>
          <TableCell class="bg-muted h-11 border-b text-right">
            <CurrencyDisplay :value="group.value" :signed="group.value < 0" bare />
          </TableCell>
        </TableRow>
        <template v-if="isOpen(group)">
          <TableRow
            v-for="purchase in group.purchases"
            :key="purchase.id"
            data-slot="purchase"
            class="cursor-pointer"
            @click="emit('openPurchase', purchase)"
          >
            <TableCell class="w-px border-b font-mono text-sm tabular-nums">
              <DateTimeDisplay fix-time :value="purchase.purchasedOn" />
            </TableCell>
            <TableCell class="border-b whitespace-normal">
              <button
                type="button"
                class="text-left hover:underline"
                @click.stop="emit('openPurchase', purchase)"
              >
                {{ purchaseDisplayName(purchase) }}</button>{{ ' '
              }}<PurchaseInstallmentBadge
                :recurring-movement="purchase.recurringMovement"
                table
                class="ml-1"
              />
            </TableCell>
            <TableCell class="border-b">{{ purchase[remainingDimension].name }}</TableCell>
            <TableCell class="border-b text-right">
              <CurrencyDisplay :value="purchase.value" :signed="purchase.value < 0" bare />
            </TableCell>
          </TableRow>
        </template>
      </template>
    </tbody>
  </table>
  <div v-else data-slot="purchases-list">
    <template v-for="group in groups" :key="group.id">
      <div
        data-slot="purchase-group"
        class="bg-muted flex h-11 cursor-pointer items-center justify-between gap-3 border-b px-4 font-semibold"
        @click="emit('toggleGroup', group.id)"
      >
        <button
          type="button"
          class="flex min-w-0 items-center gap-2 font-semibold"
          :aria-expanded="isOpen(group)"
        >
          <ChevronDown
            class="size-4 shrink-0 transition-transform"
            :class="!isOpen(group) && '-rotate-90'"
          />
          <span class="truncate">{{ group.name }}</span>
          <span class="text-muted-foreground text-[13px] font-normal">{{ group.count }}</span>
        </button>
        <CurrencyDisplay :value="group.value" :signed="group.value < 0" bare />
      </div>
      <template v-if="isOpen(group)">
        <div
          v-for="purchase in group.purchases"
          :key="purchase.id"
          data-slot="purchase"
          class="hover:bg-muted/60 grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-b px-4 py-3"
          @click="emit('openPurchase', purchase)"
        >
          <span class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[15px] font-medium">
            <button
              type="button"
              class="text-left hover:underline"
              @click.stop="emit('openPurchase', purchase)"
            >
              {{ purchaseDisplayName(purchase) }}
            </button>
            <PurchaseInstallmentBadge :recurring-movement="purchase.recurringMovement" table />
          </span>
          <CurrencyDisplay
            :value="purchase.value"
            :signed="purchase.value < 0"
            bare
            class="text-[15px]"
          />
          <span class="text-muted-foreground col-span-full truncate text-xs">
            <DateTimeDisplay fix-time :value="purchase.purchasedOn" />
            · {{ purchase[remainingDimension].name }}
          </span>
        </div>
      </template>
    </template>
  </div>
</template>
