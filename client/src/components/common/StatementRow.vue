<script setup lang="ts">
import { cn } from '@/lib/utils'

withDefaults(
  defineProps<{ label: string; variant?: 'default' | 'emphasis' | 'total'; caption?: string }>(),
  { variant: 'default', caption: undefined },
)
</script>

<template>
  <div class="grid gap-0.5" data-slot="statement-row">
    <dl
      :class="
        cn(
          'flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5',
          variant === 'total' && 'border-t pt-1.5',
          variant !== 'default' && 'font-semibold',
        )
      "
    >
      <dt :class="variant === 'default' ? 'text-muted-foreground min-w-0' : 'min-w-0'">
        {{ label }}
      </dt>
      <dd class="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap">
        <slot />
      </dd>
    </dl>
    <p v-if="caption" class="text-muted-foreground text-xs">{{ caption }}</p>
  </div>
</template>
