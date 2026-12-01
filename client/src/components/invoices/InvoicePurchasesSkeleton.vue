<script setup lang="ts">
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
</script>

<template>
  <div
    class="grid gap-6"
    role="status"
    :aria-label="$t('items-table.state.loading')"
    data-slot="purchases-skeleton"
  >
    <Card class="gap-3 p-4">
      <div class="flex items-center justify-between gap-3">
        <Skeleton class="h-4 w-24" />
        <Skeleton class="h-8 w-48" />
      </div>
      <div v-for="row in 3" :key="row" class="grid gap-1.5">
        <div class="flex items-center justify-between gap-3">
          <Skeleton class="h-3.5 w-32" />
          <Skeleton class="h-3.5 w-20" />
        </div>
        <Skeleton class="h-1.5 w-full" />
      </div>
    </Card>
    <div class="flex flex-wrap gap-2">
      <Skeleton class="h-9 w-full max-w-2xl" />
    </div>
    <Card class="gap-0 overflow-clip py-0">
      <div v-for="row in 5" :key="row" class="flex items-center gap-4 border-b px-4 py-3">
        <Skeleton class="h-3.5 w-full max-w-40" />
        <Skeleton class="ml-auto h-3.5 w-20" />
      </div>
    </Card>
  </div>
</template>
