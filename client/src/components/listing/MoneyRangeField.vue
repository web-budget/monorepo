<script setup lang="ts">
import { useId, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { inputClass } from '@/components/ui/input/inputClass'
import { cn } from '@/lib/utils'
import { parseMoneyInput } from '@/utils/money'

defineProps<{ label: string }>()

const minimum = defineModel<string>('minimum', { required: true })
const maximum = defineModel<string>('maximum', { required: true })

const { n } = useI18n()
const labelId = useId()
const fieldClass = cn(
  inputClass,
  'focus-visible:border-ring focus-visible:ring-ring/40 font-mono tabular-nums focus-visible:ring-[3px]',
)

function format(text: string) {
  return text === '' ? '' : n(Number(text), 'currency')
}

function read(event: Event, model: Ref<string>) {
  const input = event.target as HTMLInputElement
  const amount = parseMoneyInput(input.value, format(model.value))
  model.value = amount === null ? '' : String(amount)
  input.value = format(model.value)
}

function readMinimum(event: Event) {
  read(event, minimum)
}

function readMaximum(event: Event) {
  read(event, maximum)
}
</script>

<template>
  <div class="grid min-w-0 content-start gap-2" role="group" :aria-labelledby="labelId">
    <span :id="labelId" class="text-sm leading-none font-medium">{{ label }}</span>
    <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :class="fieldClass"
        :aria-label="$t('advanced-filters.range.minimum')"
        :placeholder="n(0, 'currency')"
        :value="format(minimum)"
        @input="readMinimum"
      />
      <span class="text-muted-foreground">{{ $t('advanced-filters.range.between') }}</span>
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :class="fieldClass"
        :aria-label="$t('advanced-filters.range.maximum')"
        :placeholder="n(0, 'currency')"
        :value="format(maximum)"
        @input="readMaximum"
      />
    </div>
  </div>
</template>
