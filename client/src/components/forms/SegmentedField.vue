<script setup lang="ts">
import { useField } from 'vee-validate'
import type { Component } from 'vue'
import { Label } from '@/components/ui/label'

const props = withDefaults(
  defineProps<{
    name: string
    options: { label: string; value: string; icon?: Component }[]
    label?: string
    required?: boolean
    disabled?: boolean
    class?: string
  }>(),
  { label: undefined, required: false, disabled: false, class: undefined },
)

const { value } = useField<string>(() => props.name)
</script>

<template>
  <div :class="['grid grid-cols-1 content-start gap-2 *:min-w-0', props.class]">
    <Label v-if="label"> {{ label }}<span v-if="required" class="text-destructive">*</span> </Label>
    <div
      class="bg-muted text-muted-foreground inline-flex h-auto min-h-9 w-fit max-w-full items-stretch gap-0.5 rounded-md p-1"
      role="group"
      :aria-label="label ?? name"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :aria-pressed="value === option.value"
        :disabled="disabled"
        class="aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs enabled:hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:disabled:opacity-100 inline-flex h-auto min-h-7 min-w-0 items-center justify-center gap-1.5 rounded-sm px-2 text-sm min-[360px]:px-3 font-medium transition-colors [&>svg]:size-3.5 [&>svg]:shrink-0"
        @click="value = option.value"
      >
        <component :is="option.icon" v-if="option.icon" />
        {{ option.label }}
      </button>
    </div>
  </div>
</template>
