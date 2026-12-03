<script setup lang="ts">
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'

defineProps<{ title: string; description?: string; controls?: boolean }>()
</script>

<template>
  <Card class="gap-0 overflow-hidden py-0">
    <div
      :class="
        cn(
          'flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-5 py-2.5 max-md:px-3.5',
          description && 'py-3',
        )
      "
      data-slot="section-card-header"
    >
      <div class="grid min-w-0 gap-0.5">
        <h2 class="text-base font-semibold">
          <slot name="title">{{ title }}</slot>
        </h2>
        <p v-if="description" class="text-muted-foreground text-sm">{{ description }}</p>
      </div>
      <div
        v-if="$slots.actions"
        :class="cn('flex flex-wrap items-center gap-2', controls && 'max-md:contents')"
        data-slot="section-card-actions"
      >
        <slot name="actions" />
      </div>
    </div>
    <slot />
  </Card>
</template>
