<script setup lang="ts">
import { useId } from 'vue'
import DateInput from '@/components/forms/DateInput.vue'

defineProps<{ label: string }>()

const from = defineModel<string>('from', { required: true })
const until = defineModel<string>('until', { required: true })

const labelId = useId()
</script>

<template>
  <div class="grid min-w-0 content-start gap-2" role="group" :aria-labelledby="labelId">
    <span :id="labelId" class="text-sm leading-none font-medium">{{ label }}</span>
    <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
      <DateInput v-model="from" show-error :aria-label="$t('advanced-filters.range.from')" />
      <span class="text-muted-foreground flex h-9 items-center">
        {{ $t('advanced-filters.range.between') }}
      </span>
      <DateInput v-model="until" show-error :aria-label="$t('advanced-filters.range.until')" />
    </div>
  </div>
</template>
