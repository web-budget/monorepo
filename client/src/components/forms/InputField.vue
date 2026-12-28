<script setup lang="ts">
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
    counter?: 'below' | 'beside'
    rows?: number
    hardLimit?: boolean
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
    counter: undefined,
    rows: 4,
    hardLimit: false,
  },
)

async function commitDate(
  invalid: boolean,
  typed: string,
  handleChange: (value: unknown, shouldValidate?: boolean) => void,
  handleBlur: (event?: Event, shouldValidate?: boolean) => void,
  validate: () => unknown,
) {
  if (invalid) handleChange(typed, false)
  handleBlur(undefined, false)
  await validate()
}
</script>

<template>
  <FormField
    v-slot="{ value, errors, handleChange, handleBlur, validate }"
    :name="name"
    :validate-on-model-update="false"
  >
    <FormItem :class="$props.class">
      <div v-if="counter === 'beside'" class="flex items-center justify-between gap-2">
        <FormLabel :required="required">{{ label }}</FormLabel>
        <span class="text-muted-foreground font-mono text-xs" data-slot="counter">
          {{ (value ?? '').length }}/{{ maxlength }}
        </span>
      </div>
      <FormLabel v-else :required="required">{{ label }}</FormLabel>
      <FormControl>
        <Textarea
          v-if="multiline"
          :name="name"
          :model-value="value"
          :rows="rows"
          :maxlength="hardLimit ? maxlength : undefined"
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
          @commit="
            (invalid: boolean, typed: string) =>
              commitDate(invalid, typed, handleChange, handleBlur, validate)
          "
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
      <span
        v-if="counter === 'below'"
        class="text-muted-foreground -mt-1 justify-self-end font-mono text-[11px]"
        data-slot="counter"
      >
        {{ (value ?? '').length }}/{{ maxlength }}
      </span>
    </FormItem>
  </FormField>
</template>
