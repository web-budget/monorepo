<script setup lang="ts">
import { Search, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import StatusTabs from '@/components/listing/StatusTabs.vue'
import { MASCULINE_STATUS_OPTIONS, type StatusOption } from '@/components/listing/statusOptions'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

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
  }>(),
  {
    placeholder: '',
    statusOptions: () => MASCULINE_STATUS_OPTIONS,
    counts: () => ({}),
    defaultStatus: undefined,
    dirty: false,
    embedded: false,
  },
)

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

function resetFilter() {
  filterValue.value = ''
  emit('update:filter', '')
  emit('onFilterReset')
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
      <div class="flex min-w-0 items-center gap-3 md:contents">
        <form
          role="search"
          class="flex min-w-0 flex-1 items-center md:basis-55"
          @submit.prevent="searchNow()"
        >
          <div
            class="border-input bg-card focus-within:border-ring focus-within:ring-ring/40 flex h-10 min-w-0 flex-1 items-center overflow-hidden rounded-md border transition-[border-color,box-shadow] duration-150 focus-within:ring-[3px]"
          >
            <Input
              type="search"
              class="h-full flex-1 rounded-none border-0 bg-transparent text-[15px] focus-visible:ring-0 md:text-[15px] [&::-webkit-search-cancel-button]:hidden"
              :model-value="filterValue"
              :placeholder="props.placeholder"
              :aria-label="$t('search-control.field')"
              @update:model-value="updateFilter"
              @keydown.enter.prevent="searchNow()"
            />
            <button
              v-if="filterValue"
              type="button"
              class="text-muted-foreground hover:text-foreground mr-1 rounded-sm p-1"
              :aria-label="$t('search-control.actions.clear')"
              @click="resetFilter()"
            >
              <X class="size-4" />
            </button>
            <button
              type="submit"
              class="border-input bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground flex h-full items-center border-l px-3.5"
              :aria-label="$t('search-control.actions.search')"
              :title="$t('search-control.actions.search')"
            >
              <Search class="size-4" />
            </button>
          </div>
        </form>
        <Button
          v-if="!props.embedded"
          type="button"
          variant="ghost"
          class="text-muted-foreground hover:bg-muted hover:text-foreground h-10 shrink-0 px-3"
          :disabled="!resettable"
          @click="resetAll()"
        >
          <X />{{ $t('search-control.actions.reset') }}
        </Button>
      </div>
    </div>
  </component>
</template>
