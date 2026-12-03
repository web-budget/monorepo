<script setup lang="ts">
import { RefreshCw } from 'lucide-vue-next'
import InstallmentBadge from '@/components/common/InstallmentBadge.vue'
import { Badge } from '@/components/ui/badge'
import type { PurchaseRecurringView } from '@/types'

defineProps<{
  recurringMovement?: PurchaseRecurringView | null
  table?: boolean
}>()
</script>

<template>
  <InstallmentBadge
    v-if="recurringMovement?.installments != null"
    :installment="recurringMovement.installment"
    :installments="recurringMovement.installments"
  >
    <RefreshCw v-if="table" />
  </InstallmentBadge>
  <Badge v-else-if="recurringMovement && table" variant="outline" data-slot="installment">
    <RefreshCw />{{ $t('credit-card-invoice.purchases.recurring') }}
  </Badge>
</template>
