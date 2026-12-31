<script setup lang="ts">
import { computed, ref } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import StatusTabs from '@/components/listing/StatusTabs.vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useCompact } from '@/composables/useCompact'
import type { PurchaseDimension, PurchaseGroup } from '@/utils/invoicePurchases'

const COMPACT_ROWS = 5

const props = defineProps<{
  subtotals: PurchaseGroup[]
  dimension: PurchaseDimension
  selected: string
}>()

const emit = defineEmits<{
  'update:dimension': [dimension: PurchaseDimension]
  select: [id: string]
}>()

const dimensionOptions = [
  { label: 'credit-card-invoice.purchases.cost-center', value: 'costCenter' },
  { label: 'credit-card-invoice.purchases.classification', value: 'classification' },
]

const compact = useCompact()
const showingAll = ref(false)

const collapsible = computed(() => compact.value && props.subtotals.length > COMPACT_ROWS)
const rows = computed(() =>
  collapsible.value && !showingAll.value ? props.subtotals.slice(0, COMPACT_ROWS) : props.subtotals,
)
const largest = computed(() => Math.max(0.01, ...props.subtotals.map((subtotal) => subtotal.value)))

function selectDimension(dimension: string) {
  showingAll.value = false
  emit('update:dimension', dimension as PurchaseDimension)
}

function share(value: number) {
  return `${(Math.max(0, value) / largest.value) * 100}%`
}
</script>

<template>
  <Card class="gap-3 p-4" data-slot="subtotals">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 class="text-[15px] font-semibold">{{ $t('credit-card-invoice.detail.subtotals') }}</h2>
      <StatusTabs
        :status="dimension"
        :options="dimensionOptions"
        :label="$t('credit-card-invoice.detail.subtotals-by')"
        @select="selectDimension"
      />
    </div>
    <div class="grid grid-cols-1 gap-x-8 gap-y-0.5 md:grid-cols-2">
      <button
        v-for="subtotal in rows"
        :key="subtotal.id"
        type="button"
        data-slot="subtotal"
        :aria-pressed="selected === subtotal.id"
        class="group hover:bg-muted aria-pressed:bg-highlight aria-pressed:text-highlight-foreground focus-visible:ring-ring grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-1 rounded-md px-2.5 py-2 text-left outline-none focus-visible:ring-2"
        @click="emit('select', subtotal.id)"
      >
        <span class="truncate text-sm font-medium">{{ subtotal.name }}</span>
        <span
          class="text-muted-foreground text-xs whitespace-nowrap group-aria-pressed:text-inherit"
        >
          {{ $t('credit-card-invoice.detail.purchase-count', subtotal.count) }}
        </span>
        <CurrencyDisplay
          :value="subtotal.value"
          :signed="subtotal.value < 0"
          class="text-sm font-medium whitespace-nowrap"
        />
        <span class="bg-muted col-span-full h-1 overflow-hidden rounded-full">
          <span
            class="bg-primary block h-full rounded-full"
            data-slot="subtotal-bar"
            :style="{ width: share(subtotal.value) }"
          />
        </span>
      </button>
      <span
        v-if="subtotals.length === 0"
        class="text-muted-foreground px-2.5 py-2 text-sm"
        data-slot="no-subtotals"
      >
        {{ $t('credit-card-invoice.detail.no-subtotals') }}
      </span>
    </div>
    <Button
      v-if="collapsible"
      type="button"
      variant="ghost"
      size="sm"
      class="self-start"
      @click="showingAll = !showingAll"
    >
      {{
        showingAll
          ? $t('credit-card-invoice.detail.show-less')
          : $t('credit-card-invoice.detail.show-all', { count: subtotals.length })
      }}
    </Button>
  </Card>
</template>
