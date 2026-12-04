<script setup lang="ts">
import { Check, ChevronsUpDown } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface ContextOption {
  value: string
  label: string
}

const props = defineProps<{ label: string; options: ContextOption[] }>()

const model = defineModel<string>({ required: true })

const open = ref(false)

const selectedLabel = computed(
  () => props.options.find((option) => option.value === model.value)?.label ?? '',
)

function pick(value: string) {
  model.value = value
  open.value = false
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-slot="context-select"
        class="border-input bg-card hover:bg-muted focus-visible:border-ring focus-visible:ring-ring/40 data-[state=open]:border-ring data-[state=open]:ring-ring/40 flex h-9 w-full min-w-0 items-center gap-2 rounded-md border pr-2.5 pl-3 text-left text-sm outline-none transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:ring-[3px] data-[state=open]:ring-[3px] md:w-auto"
      >
        <span class="text-muted-foreground text-[13px]">{{ label }}</span>
        <span class="min-w-0 flex-1 truncate font-medium">{{ selectedLabel }}</span>
        <ChevronsUpDown class="text-muted-foreground size-4 shrink-0" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      align="end"
      class="w-max min-w-[max(var(--reka-popover-trigger-width),13rem)] p-1"
    >
      <div
        role="group"
        :aria-label="label"
        class="grid max-h-60 gap-px overflow-x-hidden overflow-y-auto"
      >
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          data-slot="context-select-option"
          :aria-pressed="option.value === model"
          class="hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent flex min-h-8 items-center gap-2 rounded-sm px-2 text-left text-sm outline-none"
          @click="pick(option.value)"
        >
          <Check :class="['text-primary size-4 shrink-0', option.value !== model && 'invisible']" />
          <span class="whitespace-nowrap">{{ option.label }}</span>
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>
