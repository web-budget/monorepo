<script setup lang="ts">
import SectionCard from '@/components/common/SectionCard.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { BALANCE_ROW_GRID } from '@/components/wallets/balanceRowLayout'
import { cn } from '@/lib/utils'
</script>

<template>
  <SectionCard title="" aria-busy="true" data-slot="balance-skeleton">
    <template #title><Skeleton class="h-3.5 w-36" /></template>
    <div
      v-for="index in 4"
      :key="index"
      :class="cn(BALANCE_ROW_GRID, 'border-b last:border-b-0', index === 4 && 'max-md:hidden')"
      aria-hidden="true"
      data-slot="balance-skeleton-row"
    >
      <div class="grid min-w-0 gap-1.5 max-md:col-start-1 max-md:row-start-1">
        <Skeleton class="h-3.5 w-3/4" />
        <Skeleton class="h-2.5 w-1/2" />
      </div>
      <div class="grid min-w-0 gap-1.5 max-md:col-span-3 max-md:col-start-1 max-md:row-start-2">
        <Skeleton class="h-2.5" :style="{ width: `${100 - index * 15}%` }" />
        <Skeleton class="h-3 w-1/2" />
      </div>
      <Skeleton
        class="h-5 w-30 justify-self-end max-md:col-start-2 max-md:row-start-1 max-md:w-20"
      />
      <span class="max-md:col-start-3 max-md:row-start-1" />
    </div>
  </SectionCard>
</template>
