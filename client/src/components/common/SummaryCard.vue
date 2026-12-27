<script setup lang="ts">
import { computed, useSlots, type HTMLAttributes } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const props = defineProps<{
  label: string
  value?: number | null
  tone?: 'income' | 'expense'
  signed?: boolean
  glued?: boolean
  zeroIfNull?: boolean
  note?: string
  class?: HTMLAttributes['class']
}>()

const slots = useSlots()
const hasNote = computed(() => Boolean(slots.note) || Boolean(props.note))
</script>

<template>
  <Card
    :class="
      cn(
        '@container grid content-start gap-1 p-4',
        'max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-0 max-md:min-h-14.5 max-md:px-3.5 max-md:py-3',
        props.class,
      )
    "
  >
    <span
      :class="
        cn(
          'text-muted-foreground truncate text-xs leading-4 max-md:col-start-1 max-md:row-start-1',
          !hasNote && 'max-md:row-span-2',
        )
      "
      data-slot="summary-label"
    >
      {{ label }}
    </span>
    <span
      class="font-mono text-xl leading-7 font-semibold tracking-tight whitespace-nowrap tabular-nums max-md:col-start-2 max-md:row-span-2 max-md:row-start-1 max-md:text-right max-md:text-lg md:@max-[10rem]:text-base"
      data-slot="summary-value"
    >
      <slot name="value">
        <CurrencyDisplay
          :value="value ?? null"
          :tone="tone"
          :signed="signed"
          :glued="glued"
          :zero-if-null="zeroIfNull"
        />
      </slot>
    </span>
    <span
      class="text-muted-foreground min-h-5 truncate text-xs leading-5 max-md:col-start-1 max-md:row-start-2 max-md:min-h-0 max-md:leading-4"
      data-slot="summary-note"
    >
      <slot name="note">{{ note }}</slot>
    </span>
  </Card>
</template>
