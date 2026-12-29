<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { useI18n } from 'vue-i18n'
import { cn } from '@/lib/utils'
import { parseMoneyInput } from '@/utils/money'

const props = defineProps<{
  modelValue: number | null
  label: string
  class?: HTMLAttributes['class']
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()

const CURRENCY_SYMBOL = /^R\$\s*/

const { n } = useI18n()

function format(value: number | null) {
  return value === null ? '' : n(value, 'currency').replace(CURRENCY_SYMBOL, '')
}

function read(event: Event) {
  const input = event.target as HTMLInputElement
  const amount = parseMoneyInput(input.value, format(props.modelValue))
  input.value = format(amount)
  emit('update:modelValue', amount)
}
</script>

<template>
  <div
    data-slot="input-group"
    :class="
      cn(
        'border-input bg-card ml-auto flex h-8 w-36 items-center overflow-hidden rounded-md border text-sm shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-ring/40 focus-within:ring-[3px]',
        props.class,
      )
    "
  >
    <span
      aria-hidden="true"
      class="border-input bg-muted text-muted-foreground flex h-full items-center border-r px-2.5 font-mono text-xs"
      >R$</span
    >
    <input
      type="text"
      inputmode="numeric"
      autocomplete="off"
      data-slot="input"
      :aria-label="label"
      :value="format(modelValue)"
      :placeholder="format(0)"
      class="h-full min-w-0 flex-1 bg-transparent px-3 text-right font-mono tabular-nums outline-none"
      @input="read"
      @click.stop
    />
  </div>
</template>
