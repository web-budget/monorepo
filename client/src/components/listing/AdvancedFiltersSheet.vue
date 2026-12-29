<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useCompact } from '@/composables/useCompact'

type FilterValues = Record<string, string>

const COUNT_DELAY_MS = 250

const props = defineProps<{
  applied: FilterValues
  keys: readonly string[]
  currentCount: number
  count: (draft: FilterValues) => Promise<number | null>
  viewLabel: (count: number) => string
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{ apply: [draft: FilterValues] }>()

const compact = useCompact()

const draft = ref<FilterValues>({})
const total = ref(props.currentCount)
const version = ref(0)
const openedWith = ref('')
let latestCount = 0

const empty = computed(() => Object.keys(draft.value).length === 0)

function draftOf(values: FilterValues): FilterValues {
  return Object.fromEntries(props.keys.flatMap((key) => (values[key] ? [[key, values[key]]] : [])))
}

function set(key: string, value: string) {
  draft.value = draftOf({ ...draft.value, [key]: value })
}

function clear() {
  draft.value = {}
  version.value++
}

function apply() {
  emit('apply', { ...draft.value })
  open.value = false
}

const recount = useDebounceFn(async (ticket: number) => {
  if (ticket !== latestCount) {
    return
  }
  const result = await props.count({ ...draft.value })
  if (ticket === latestCount && result !== null) {
    total.value = result
  }
}, COUNT_DELAY_MS)

watch(open, (isOpen) => {
  if (isOpen) {
    const initial = draftOf(props.applied)
    openedWith.value = JSON.stringify(initial)
    total.value = props.currentCount
    draft.value = initial
    version.value++
  } else {
    latestCount++
  }
})

watch(draft, (values) => {
  const ticket = ++latestCount
  if (JSON.stringify(values) === openedWith.value) {
    total.value = props.currentCount
    return
  }
  void recount(ticket)
})
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      :side="compact ? 'bottom' : 'right'"
      :close-label="$t('advanced-filters.close')"
      data-slot="advanced-filters-sheet"
      :class="compact ? 'max-h-[88dvh] gap-0 rounded-t-lg p-0' : 'w-100 gap-0 p-0 sm:max-w-100'"
    >
      <div class="flex h-12 shrink-0 items-center border-b px-4">
        <SheetTitle class="text-base font-semibold">{{ $t('advanced-filters.title') }}</SheetTitle>
        <SheetDescription class="sr-only">
          {{ $t('advanced-filters.description') }}
        </SheetDescription>
      </div>
      <div :key="version" class="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4">
        <slot :draft="draft" :set="set" />
      </div>
      <div class="flex shrink-0 gap-2 border-t p-3">
        <Button type="button" variant="outline" :disabled="empty" @click="clear()">
          {{ $t('search-control.actions.reset') }}
        </Button>
        <Button type="button" class="flex-1" @click="apply()">{{ viewLabel(total) }}</Button>
      </div>
    </SheetContent>
  </Sheet>
</template>
