<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { X } from 'lucide-vue-next'
import { computed, ref, useSlots, watch } from 'vue'
import SearchField from '@/components/listing/SearchField.vue'
import StatusTabs from '@/components/listing/StatusTabs.vue'
import { MASCULINE_STATUS_OPTIONS, type StatusOption } from '@/components/listing/statusOptions'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const props = withDefaults(
  defineProps<{
    filter: string
    status: string
    placeholder?: string
    statusOptions?: StatusOption[]
    counts?: Record<string, number | null | undefined>
    defaultStatus?: string
    dirty?: boolean
    embedded?: boolean
    searchable?: boolean
  }>(),
  {
    placeholder: '',
    statusOptions: () => MASCULINE_STATUS_OPTIONS,
    counts: () => ({}),
    defaultStatus: undefined,
    dirty: false,
    embedded: false,
    searchable: true,
  },
)

const slots = useSlots()
const compact = useMediaQuery('(max-width: 767px)')

const resetClass = 'text-muted-foreground hover:bg-muted hover:text-foreground h-10 shrink-0 px-3'

const separateReset = computed(() => !props.searchable || Boolean(slots.chips))
const resetInSearchRow = computed(() => compact.value && !props.embedded && !separateReset.value)
const searchRow = computed(
  () => props.searchable || resetInSearchRow.value || (compact.value && Boolean(slots.advanced)),
)
const trailingRow = computed(() => Boolean(slots.chips) || (compact.value && separateReset.value))

const emit = defineEmits<{
  'update:status': [status: string]
  'update:filter': [filter: string]
  onFilterChange: []
  onFilterReset: []
  reset: []
}>()

const filterValue = ref(props.filter)

const initialStatus = computed(() => props.defaultStatus ?? props.statusOptions[0]?.value)

const resettable = computed(
  () =>
    filterValue.value !== '' ||
    (initialStatus.value !== undefined && props.status !== initialStatus.value) ||
    props.dirty,
)

watch(
  () => props.filter,
  (filter) => {
    filterValue.value = filter
  },
)

function updateFilter(value: string | number) {
  filterValue.value = String(value)
  emit('update:filter', filterValue.value)
}

function searchNow() {
  emit('onFilterChange')
}

function selectStatus(status: string) {
  emit('update:status', status)
  emit('onFilterChange')
}

function resetAll() {
  filterValue.value = ''
  emit('update:filter', '')
  if (initialStatus.value !== undefined) {
    emit('update:status', initialStatus.value)
  }
  emit('reset')
}
</script>

<template>
  <component
    :is="props.embedded ? 'div' : Card"
    :class="props.embedded ? undefined : 'p-4'"
    :data-slot="props.embedded ? undefined : 'filter-card'"
  >
    <div class="flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
      <StatusTabs
        v-if="props.statusOptions.length > 0"
        :status="props.status"
        :options="props.statusOptions"
        :counts="props.counts"
        @select="selectStatus"
      />
      <div v-if="$slots.default" class="flex flex-col gap-3 md:contents">
        <slot />
      </div>
      <div v-if="searchRow" class="flex min-w-0 items-center gap-3 md:contents">
        <SearchField
          v-if="props.searchable"
          class="min-w-0 flex-1 md:basis-55"
          :filter="filterValue"
          :placeholder="props.placeholder"
          @update:filter="updateFilter"
          @on-filter-change="searchNow()"
          @on-filter-reset="emit('onFilterReset')"
        />
        <slot v-if="compact" name="advanced" />
        <Button
          v-if="resetInSearchRow"
          type="button"
          variant="ghost"
          :class="resetClass"
          :disabled="!resettable"
          @click="resetAll()"
        >
          <X />{{ $t('search-control.actions.reset') }}
        </Button>
      </div>
      <div v-if="$slots.filters" class="flex flex-col gap-3 md:contents">
        <slot name="filters" />
      </div>
      <slot v-if="!compact" name="advanced" />
      <Button
        v-if="!compact && !props.embedded"
        type="button"
        variant="ghost"
        :class="resetClass"
        :disabled="!resettable"
        @click="resetAll()"
      >
        <X />{{ $t('search-control.actions.reset') }}
      </Button>
      <div
        v-if="trailingRow"
        data-slot="filter-chips-row"
        class="flex min-w-0 flex-wrap items-center gap-2 empty:hidden md:basis-full"
      >
        <slot name="chips" />
        <Button
          v-if="compact && separateReset && resettable"
          type="button"
          variant="ghost"
          size="sm"
          class="text-muted-foreground hover:bg-muted hover:text-foreground h-7 px-2 text-[13px]"
          @click="resetAll()"
        >
          <X class="size-3.5" />{{ $t('search-control.actions.reset') }}
        </Button>
      </div>
    </div>
  </component>
</template>
