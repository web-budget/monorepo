<script setup lang="ts" generic="Value extends string | string[] = string">
import { Check, ChevronDown } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { filterOptions, type ComboboxOption } from '@/utils/comboboxSearch'

const props = withDefaults(
  defineProps<{
    label: string
    options: ComboboxOption[]
    allLabel: string
    searchPlaceholder?: string
    multiple?: boolean
    counts?: Record<string, number | null | undefined>
    defaultValue?: Value
    class?: string
  }>(),
  {
    searchPlaceholder: undefined,
    multiple: false,
    counts: undefined,
    defaultValue: undefined,
    class: undefined,
  },
)

const model = defineModel<Value>({ required: true })

const open = ref(false)
const query = ref('')

function listOf(value: string | string[]): string[] {
  if (Array.isArray(value)) {
    return value
  }
  return value === '' ? [] : [value]
}

const chosen = computed(() => listOf(model.value))
const chosenOptions = computed(() =>
  props.options.filter((option) => chosen.value.includes(option.value)),
)
const filtered = computed(() =>
  filterOptions(props.options, query.value).map(({ option }) => option),
)
const showAll = computed(() => query.value.trim() === '')
const rows = computed(() => [
  ...(showAll.value ? [{ value: '', label: props.allLabel }] : []),
  ...filtered.value,
])
const applied = computed(() => {
  const initial = listOf(props.defaultValue ?? '')
  return (
    chosen.value.length !== initial.length || chosen.value.some((value) => !initial.includes(value))
  )
})
const selectedLabel = computed(() => {
  const [first, second] = chosenOptions.value
  if (first === undefined) {
    return props.allLabel
  }
  if (second === undefined) {
    return first.label
  }
  return chosenOptions.value.length === 2
    ? `${first.label}, ${second.label}`
    : `${first.label} +${chosenOptions.value.length - 1}`
})

watch(open, (isOpen) => {
  if (!isOpen) {
    query.value = ''
  }
})

function isOn(value: string) {
  return value === '' ? chosen.value.length === 0 : chosen.value.includes(value)
}

function pick(value: string) {
  if (!props.multiple) {
    model.value = value as Value
    open.value = false
    return
  }
  const toggled = isOn(value)
    ? chosen.value.filter((candidate) => candidate !== value)
    : [...chosen.value, value]
  const next = value === '' ? [] : toggled
  const ordered = props.options
    .filter((option) => next.includes(option.value))
    .map((option) => option.value)
  if (ordered.join() !== chosen.value.join()) {
    model.value = ordered as Value
  }
}

function countOf(value: string): number | null {
  return props.counts?.[value] ?? null
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-slot="bar-filter"
        :data-applied="applied"
        :class="
          cn(
            'border-input bg-card hover:bg-muted focus-visible:border-ring focus-visible:ring-ring/40 data-[state=open]:border-ring data-[state=open]:ring-ring/40 flex h-10 w-full min-w-0 items-center gap-2 rounded-md border pr-2.5 pl-3 text-left text-sm outline-none transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:ring-[3px] data-[state=open]:ring-[3px] md:w-45',
            applied && 'bg-accent text-accent-foreground border-primary/45 hover:bg-accent',
            props.class,
          )
        "
      >
        <span :class="applied ? 'opacity-80' : 'text-muted-foreground'">{{ label }}</span>
        <span class="min-w-0 flex-1 truncate font-medium">{{ selectedLabel }}</span>
        <ChevronDown
          :class="['size-4 shrink-0', applied ? 'opacity-80' : 'text-muted-foreground']"
        />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" class="w-(--reka-popover-trigger-width) min-w-52 p-1">
      <input
        v-if="searchPlaceholder !== undefined"
        v-model="query"
        type="search"
        class="border-border placeholder:text-muted-foreground mb-1 h-8 w-full border-b bg-transparent px-2 text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
        :placeholder="searchPlaceholder"
        :aria-label="searchPlaceholder"
      />
      <div role="group" :aria-label="label" class="grid max-h-60 gap-px overflow-y-auto">
        <button
          v-for="row in rows"
          :key="row.value"
          type="button"
          data-slot="bar-filter-option"
          :role="multiple ? 'checkbox' : undefined"
          :aria-pressed="multiple ? undefined : isOn(row.value)"
          :aria-checked="multiple ? isOn(row.value) : undefined"
          class="hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent flex min-h-8 items-center gap-2 rounded-sm px-2 text-left text-sm outline-none"
          @click="pick(row.value)"
        >
          <span
            v-if="multiple"
            data-slot="bar-filter-checkbox"
            :class="[
              'flex size-4 shrink-0 items-center justify-center rounded-xs border',
              isOn(row.value)
                ? 'bg-primary border-primary text-primary-foreground'
                : 'border-input bg-card',
            ]"
          >
            <Check v-if="isOn(row.value)" class="size-3 stroke-3" />
          </span>
          <Check
            v-else
            :class="['text-primary size-4 shrink-0', !isOn(row.value) && 'invisible']"
          />
          <span class="truncate">{{ row.label }}</span>
          <span
            v-if="countOf(row.value) !== null"
            data-slot="bar-filter-count"
            class="text-muted-foreground ml-auto pl-4 font-mono text-xs tabular-nums"
          >
            {{ countOf(row.value) }}
          </span>
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>
