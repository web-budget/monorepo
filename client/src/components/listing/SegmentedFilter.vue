<script setup lang="ts">
import { useId } from 'vue'

interface SegmentOption {
  value: string
  label: string
}

defineProps<{ label: string; options: SegmentOption[] }>()

const model = defineModel<string>({ required: true })

const labelId = useId()
</script>

<template>
  <div class="grid min-w-0 content-start gap-2">
    <span :id="labelId" class="text-sm leading-none font-medium">{{ label }}</span>
    <div
      role="group"
      :aria-labelledby="labelId"
      class="bg-muted flex gap-0.5 rounded-md p-0.75"
      data-slot="segmented-filter"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :aria-pressed="option.value === model"
        class="text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs focus-visible:ring-ring h-7.5 flex-1 rounded-sm text-sm font-medium outline-none focus-visible:ring-2"
        @click="model = option.value"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>
