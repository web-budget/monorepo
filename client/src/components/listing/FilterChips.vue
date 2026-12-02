<script setup lang="ts">
import { X } from 'lucide-vue-next'

export interface FilterChip {
  key: string
  label: string
  value?: string
}

defineProps<{ chips: FilterChip[] }>()

const emit = defineEmits<{ edit: []; remove: [key: string] }>()
</script>

<template>
  <span
    v-for="chip in chips"
    :key="chip.key"
    data-slot="filter-chip"
    class="bg-accent text-accent-foreground inline-flex h-7 max-w-full items-center rounded-md pr-0.5 text-[13px] whitespace-nowrap"
  >
    <button
      type="button"
      class="focus-visible:ring-ring inline-flex h-7 min-w-0 items-center gap-1 truncate rounded-l-md pr-1 pl-2.5 underline-offset-2 outline-none hover:underline focus-visible:ring-2"
      @click="emit('edit')"
    >
      <template v-if="chip.value !== undefined">
        {{ chip.label }}: <b class="font-semibold">{{ chip.value }}</b>
      </template>
      <b v-else class="font-semibold">{{ chip.label }}</b>
    </button>
    <button
      type="button"
      class="hover:bg-primary/15 focus-visible:ring-ring inline-flex rounded-xs p-1 outline-none focus-visible:ring-2"
      :aria-label="$t('advanced-filters.remove', { name: chip.label })"
      @click="emit('remove', chip.key)"
    >
      <X class="size-3.5" />
    </button>
  </span>
</template>
