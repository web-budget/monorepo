<script setup lang="ts">
import { CalendarDate, type DateValue } from '@internationalized/date'
import { CalendarIcon } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatLocalDate } from '@/utils/localDate'
import { formatTypedDate, isoToTypedDate, parseTypedDate } from '@/utils/typedDate'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue: string
    disabled?: boolean
    class?: string
    showError?: boolean
  }>(),
  { disabled: false, class: undefined, showError: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  commit: [invalid: boolean, text: string]
}>()

const { t, locale } = useI18n()

function isInvalidText(value: string) {
  return value !== '' && parseTypedDate(isoToTypedDate(value)) === null
}

const text = ref(
  isInvalidText(props.modelValue) ? props.modelValue : isoToTypedDate(props.modelValue),
)
const invalid = ref(isInvalidText(props.modelValue))
let lastEmitted = props.modelValue
const calendarOpen = ref(false)

watch(
  () => props.modelValue,
  (value) => {
    if (value !== lastEmitted) {
      lastEmitted = value
      invalid.value = isInvalidText(value)
      text.value = invalid.value ? value : isoToTypedDate(value)
    }
  },
)

const calendarValue = computed(() => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(props.modelValue)
  return match ? new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3])) : undefined
})

function emitValue(value: string, wasInvalid: boolean, typed = '') {
  invalid.value = wasInvalid
  const parentHoldsTypedText = wasInvalid && props.modelValue === typed
  if (value !== lastEmitted && !parentHoldsTypedText) {
    lastEmitted = value
    emit('update:modelValue', value)
  }
  emit('commit', wasInvalid, typed)
}

function commit() {
  const typed = text.value.trim()
  if (typed === '') {
    emitValue('', false)
    return
  }
  const date = parseTypedDate(typed)
  if (date === null) {
    emitValue('', true, typed)
    return
  }
  text.value = formatTypedDate(date)
  emitValue(formatLocalDate(date), false)
}

function pick(value: DateValue | undefined) {
  const isoDate = value ? value.toString() : ''
  calendarOpen.value = false
  text.value = isoToTypedDate(isoDate)
  emitValue(isoDate, false)
}
</script>

<template>
  <div :class="['relative', props.class]" data-slot="date-input">
    <Input
      v-bind="$attrs"
      :model-value="text"
      inputmode="numeric"
      autocomplete="off"
      :placeholder="t('date-input.placeholder')"
      :disabled="disabled"
      :aria-invalid="invalid || undefined"
      class="pr-9 font-mono"
      @update:model-value="text = String($event)"
      @blur="commit"
      @keydown.enter="commit"
    />
    <Popover v-model:open="calendarOpen">
      <PopoverTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="text-muted-foreground absolute top-0 right-0"
          :disabled="disabled"
          :aria-label="t('date-input.open-calendar')"
        >
          <CalendarIcon class="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" class="w-auto p-0">
        <Calendar
          :model-value="calendarValue"
          :locale="locale"
          initial-focus
          @update:model-value="pick"
        />
      </PopoverContent>
    </Popover>
    <p v-if="showError && invalid" class="text-destructive mt-1 text-xs">
      {{ t('validation.invalid-date') }}
    </p>
  </div>
</template>
