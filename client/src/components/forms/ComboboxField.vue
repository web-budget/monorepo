<script setup lang="ts">
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import ComboboxPicker from '@/components/forms/ComboboxPicker.vue'
import type { ComboboxOption } from '@/utils/comboboxSearch'

withDefaults(
  defineProps<{
    name: string
    label: string
    options: ComboboxOption[]
    searchPlaceholder: string
    emptyMessage: string
    placeholder?: string
    loading?: boolean
    required?: boolean
  }>(),
  {
    placeholder: undefined,
    loading: false,
    required: false,
  },
)
</script>

<template>
  <FormField v-slot="{ componentField }" :name="name">
    <FormItem>
      <FormLabel :required="required">{{ label }}</FormLabel>
      <FormControl>
        <ComboboxPicker
          :model-value="componentField.modelValue"
          :options="options"
          :placeholder="placeholder"
          :search-placeholder="searchPlaceholder"
          :empty-message="emptyMessage"
          :loading-message="$t('form.combobox.loading')"
          :trigger-label="label"
          :loading="loading"
          @update:model-value="componentField['onUpdate:modelValue']?.($event)"
        />
      </FormControl>
      <FormMessage />
    </FormItem>
  </FormField>
</template>
