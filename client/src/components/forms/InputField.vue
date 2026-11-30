<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import DateInput from '@/components/forms/DateInput.vue'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

withDefaults(
  defineProps<{
    name: string
    label: string
    type?: 'text' | 'number' | 'date' | 'email'
    placeholder?: string
    autocomplete?: string
    inputmode?: 'numeric'
    disabled?: boolean
    maxlength?: number
    multiline?: boolean
    required?: boolean
    mono?: boolean
    hint?: string
    class?: string
  }>(),
  {
    type: 'text',
    placeholder: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    disabled: false,
    maxlength: undefined,
    multiline: false,
    required: false,
    mono: false,
    hint: undefined,
    class: undefined,
  },
)

const { t } = useI18n()

async function commitDate(
  invalid: boolean,
  field: { handleBlur: (event?: Event, shouldValidate?: boolean) => void; validate: () => unknown },
  setErrors: (message: string) => void,
) {
  field.handleBlur(undefined, false)
  await field.validate()
  if (invalid) setErrors(t('validation.invalid-date'))
}
</script>

<template>
  <FormField
    v-slot="{ value, errors, handleChange, handleBlur, validate, setErrors }"
    :name="name"
    :validate-on-model-update="false"
  >
    <FormItem :class="$props.class">
      <FormLabel :required="required">{{ label }}</FormLabel>
      <FormControl>
        <Textarea
          v-if="multiline"
          :name="name"
          :model-value="value"
          rows="4"
          :placeholder="placeholder"
          :disabled="disabled"
          @update:model-value="handleChange($event, errors.length > 0)"
          @blur="handleBlur"
        />
        <DateInput
          v-else-if="type === 'date'"
          :name="name"
          :model-value="value ?? ''"
          :disabled="disabled"
          @update:model-value="handleChange($event, errors.length > 0)"
          @commit="(invalid: boolean) => commitDate(invalid, { handleBlur, validate }, setErrors)"
        />
        <Input
          v-else
          :name="name"
          :model-value="value"
          :type="type"
          :step="type === 'number' ? 'any' : undefined"
          :placeholder="placeholder"
          :autocomplete="autocomplete"
          :inputmode="inputmode"
          :maxlength="maxlength"
          :disabled="disabled"
          :class="mono && 'font-mono'"
          @update:model-value="handleChange($event, errors.length > 0)"
          @blur="handleBlur"
        />
      </FormControl>
      <FormDescription v-if="hint">{{ hint }}</FormDescription>
      <FormMessage />
    </FormItem>
  </FormField>
</template>
