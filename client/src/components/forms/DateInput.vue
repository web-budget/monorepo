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
  }>(),
  { disabled: false, class: undefined },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  commit: [invalid: boolean]
}>()

const { t, locale } = useI18n()

const text = ref(isoToTypedDate(props.modelValue))
const invalid = ref(false)
const calendarOpen = ref(false)

watch(
  () => props.modelValue,
  (value) => {
    if (value !== '' || !invalid.value) {
      text.value = isoToTypedDate(value)
      invalid.value = false
    }
  },
)

const calendarValue = computed(() => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(props.modelValue)
  return match ? new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3])) : undefined
})

function commit() {
  const typed = text.value.trim()
  if (typed === '') {
    invalid.value = false
    emit('update:modelValue', '')
    emit('commit', false)
    return
  }
  const date = parseTypedDate(typed)
  if (date === null) {
    invalid.value = true
    emit('update:modelValue', '')
    emit('commit', true)
    return
  }
  invalid.value = false
  text.value = formatTypedDate(date)
  emit('update:modelValue', formatLocalDate(date))
  emit('commit', false)
}

function pick(value: DateValue | undefined) {
  const isoDate = value ? value.toString() : ''
  calendarOpen.value = false
  invalid.value = false
  text.value = isoToTypedDate(isoDate)
  emit('update:modelValue', isoDate)
  emit('commit', false)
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
  </div>
</template>
