<script setup lang="ts">
import { ReceiptText } from 'lucide-vue-next'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'

defineProps<{
  shown: number
  total: number
  sum: number
  filtered: boolean
  payment: { id: string; name: string } | null
}>()
</script>

<template>
  <div
    class="text-muted-foreground flex flex-col items-start gap-x-4 gap-y-2 px-4 py-2.5 text-[13px] md:flex-row md:flex-wrap md:items-center md:justify-between"
    data-slot="purchases-footer"
  >
    <span data-slot="purchases-count">
      <i18n-t
        v-if="filtered"
        keypath="credit-card-invoice.detail.shown-of-total"
        :plural="total"
        tag="span"
        scope="global"
      >
        <template #shown>
          <b class="text-foreground font-medium">{{ shown }}</b>
        </template>
        <template #total>{{ total }}</template>
      </i18n-t>
      <template v-else>{{ $t('credit-card-invoice.detail.purchase-count', total) }}</template>
      <template v-if="filtered">
        ·
        <CurrencyDisplay :value="sum" :signed="sum < 0" class="text-foreground font-medium" />
      </template>
    </span>
    <span v-if="payment" class="flex min-w-0 items-center gap-2" data-slot="payment-link">
      <ReceiptText class="size-4 shrink-0" />
      <span>
        {{ $t('credit-card-invoice.detail.payment-bar') }}
        <RouterLink
          :to="{ name: 'movements.detail', params: { id: payment.id } }"
          class="text-foreground font-medium underline-offset-[3px] hover:underline"
        >
          {{ payment.name }}
        </RouterLink>
      </span>
    </span>
  </div>
</template>
