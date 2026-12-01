<script setup lang="ts">
import SearchField from '@/components/listing/SearchField.vue'
import StatusTabs from '@/components/listing/StatusTabs.vue'
import { MASCULINE_STATUS_OPTIONS, type StatusOption } from '@/components/listing/statusOptions'

const props = withDefaults(
  defineProps<{
    filter: string
    status: string
    placeholder?: string
    statusOptions?: StatusOption[]
    counts?: Record<string, number | null | undefined>
  }>(),
  {
    placeholder: '',
    statusOptions: () => MASCULINE_STATUS_OPTIONS,
    counts: () => ({}),
  },
)

const emit = defineEmits<{
  'update:status': [status: string]
  'update:filter': [filter: string]
  onFilterChange: []
  onFilterReset: []
}>()

function selectStatus(status: string) {
  emit('update:status', status)
  emit('onFilterChange')
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3">
    <SearchField
      class="w-full max-w-2xl min-w-0 basis-full lg:flex-1 lg:basis-0"
      :filter="props.filter"
      :placeholder="props.placeholder"
      @update:filter="emit('update:filter', $event)"
      @on-filter-change="emit('onFilterChange')"
      @on-filter-reset="emit('onFilterReset')"
    />
    <div
      v-if="props.statusOptions.length > 0 || $slots.default"
      class="flex flex-wrap items-center gap-3 max-md:w-full max-md:min-w-0"
    >
      <StatusTabs
        v-if="props.statusOptions.length > 0"
        :status="props.status"
        :options="props.statusOptions"
        :counts="props.counts"
        @select="selectStatus"
      />
      <slot />
    </div>
  </div>
</template>
