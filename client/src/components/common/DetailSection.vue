<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const THIRDS = 'md:flex md:flex-wrap md:*:basis-[calc((100%-3rem)/3)]'

const props = withDefaults(defineProps<{ title: string; columns?: string }>(), {
  columns: 'md:grid-cols-2',
})

const layout = computed(() => props.columns.replace('md:grid-cols-3', THIRDS))
</script>

<template>
  <section
    class="grid gap-3 border-b p-5 last:border-b-0 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8"
  >
    <h2 class="text-base font-semibold">{{ title }}</h2>
    <dl :class="cn('grid grid-cols-1 gap-x-6 gap-y-4', layout)">
      <slot />
    </dl>
  </section>
</template>
