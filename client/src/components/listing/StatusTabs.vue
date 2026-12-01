<script setup lang="ts">
import { onMounted, useTemplateRef, watch } from 'vue'
import type { StatusOption } from '@/components/listing/statusOptions'

const props = defineProps<{
  status: string
  options: StatusOption[]
  counts?: Record<string, number | null | undefined>
  label?: string
}>()

const emit = defineEmits<{ select: [status: string] }>()

const group = useTemplateRef<HTMLElement>('group')

function revealSelectedTab() {
  const container = group.value!
  const selected = container.querySelector('[aria-pressed="true"]')
  if (!selected) return
  const containerBox = container.getBoundingClientRect()
  const selectedBox = selected.getBoundingClientRect()
  if (selectedBox.left < containerBox.left) {
    container.scrollLeft -= containerBox.left - selectedBox.left
  } else if (selectedBox.right > containerBox.right) {
    container.scrollLeft += selectedBox.right - containerBox.right
  }
}

onMounted(revealSelectedTab)

watch(() => props.status, revealSelectedTab, { flush: 'post' })
</script>

<template>
  <div
    ref="group"
    class="bg-muted inline-flex h-9 w-fit items-center gap-0.5 rounded-md p-1 max-md:w-full max-md:max-w-full max-md:overflow-x-auto max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
    role="group"
    :aria-label="label ?? $t('search-control.status')"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="status === option.value"
      class="text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-sm font-medium transition-colors max-md:flex-1 max-md:gap-1 max-md:px-1.5 max-md:text-[13px]"
      @click="emit('select', option.value)"
    >
      {{ $t(option.label) }}
      <span
        v-if="counts?.[option.value] != null"
        class="font-mono text-xs tabular-nums"
        data-slot="status-count"
      >
        {{ counts[option.value] }}
      </span>
    </button>
  </div>
</template>
