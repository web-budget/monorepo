<script setup lang="ts" generic="T extends ItemsTableItem">
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-vue-next'
import { computed, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import SectionCardHeader from '@/components/common/SectionCardHeader.vue'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import ItemsTableFooter from '@/components/listing/ItemsTableFooter.vue'
import ItemsTableState from '@/components/listing/ItemsTableState.vue'
import TruncatedText from '@/components/listing/TruncatedText.vue'
import {
  MINIMUM_PAGE_SIZE,
  type ItemsTableColumn,
  type ItemsTableItem,
  type ItemsTablePageEvent,
  type ItemsTableRowEvent,
  type ItemsTableSortEvent,
} from '@/components/listing/itemsTable'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCompact } from '@/composables/useCompact'
import { cn } from '@/lib/utils'
import { DEFAULT_SORT_DIRECTION, DEFAULT_SORT_FIELD } from '@/utils/pageRequest'

const props = withDefaults(
  defineProps<{
    data: T[]
    totalElements: number
    columns?: ItemsTableColumn[]
    showStatus?: boolean
    pageSize?: number
    currentPage?: number
    loading?: boolean
    detailRoute?: string
    linkField?: string
    markedRow?: (item: T) => boolean
    pickedRow?: (item: T) => boolean
    summary?: string
    feminineStatus?: boolean
    sortedField?: string
    sortedOrder?: 'asc' | 'desc'
    noun?: string
    defaultSortField?: string
    activeSortIconOnly?: boolean
    hideFooter?: boolean
    hideActions?: boolean
    statusSortable?: boolean
    compactStatus?: boolean
    title?: string
    rowId?: (item: T) => string
    focusableRows?: boolean
    emptyMessage?: string
    errorMessage?: string
  }>(),
  {
    columns: () => [],
    showStatus: true,
    pageSize: MINIMUM_PAGE_SIZE,
    currentPage: 0,
    loading: false,
    detailRoute: undefined,
    linkField: undefined,
    markedRow: undefined,
    pickedRow: undefined,
    summary: undefined,
    feminineStatus: false,
    sortedField: undefined,
    sortedOrder: undefined,
    noun: undefined,
    defaultSortField: DEFAULT_SORT_FIELD,
    activeSortIconOnly: false,
    hideFooter: false,
    hideActions: false,
    statusSortable: true,
    compactStatus: false,
    title: undefined,
    rowId: undefined,
    focusableRows: false,
    emptyMessage: undefined,
    errorMessage: undefined,
  },
)

const emit = defineEmits<{
  pageChanged: [event: ItemsTablePageEvent]
  rowSelected: [event: ItemsTableRowEvent<T>]
  tableSorted: [event: ItemsTableSortEvent]
  retry: []
}>()

defineSlots<{
  actions?(props: { item: T }): unknown
  'before-cards'?(): unknown
  'before-title'?(props: { item: T }): unknown
  'header-actions'?(): unknown
  'before-body'?(): unknown
  'empty-action'?(): unknown
  [slot: `header-${string}`]: (() => unknown) | undefined
  [slot: `cell-${string}`]:
    ((props: { item: T; value: unknown; compact?: boolean }) => unknown) | undefined
}>()

const PINNED_CELL = 'sticky right-0 shadow-[inset_1px_0_0_var(--border)] transition-colors'
const PINNED_BACKGROUND =
  'bg-card group-hover/row:bg-[color-mix(in_srgb,var(--muted)_60%,var(--card))]'
const PINNED_PICKED_BACKGROUND = 'bg-accent'

const { t } = useI18n()
const slots = useSlots()
const compact = useCompact()

const sortField = ref<string | null>(null)
const sortDirection = ref<'asc' | 'desc' | null>(null)

watch(
  () => [props.sortedField, props.sortedOrder],
  () => {
    if (props.sortedField === undefined) {
      return
    }
    const isDefault =
      !props.activeSortIconOnly &&
      props.sortedField === DEFAULT_SORT_FIELD &&
      props.sortedOrder === DEFAULT_SORT_DIRECTION
    sortField.value = isDefault ? null : props.sortedField
    sortDirection.value = isDefault ? null : (props.sortedOrder ?? DEFAULT_SORT_DIRECTION)
  },
  { immediate: true },
)

const hasCustomDefaultSort = computed(() => props.defaultSortField !== DEFAULT_SORT_FIELD)
const hasActions = computed(() => !props.hideActions && slots.actions !== undefined)
const columnCount = computed(
  () => props.columns.length + (props.showStatus ? 1 : 0) + (hasActions.value ? 1 : 0),
)
const linkedField = computed(() => props.linkField ?? props.columns[0]?.field ?? '')
const compactCards = computed(
  () => props.title !== undefined || props.columns.some((column) => column.mobile !== undefined),
)
const stateKind = computed(() => {
  if (props.errorMessage !== undefined) {
    return 'error'
  }
  const empty = !props.loading && props.data.length === 0
  return empty && props.emptyMessage !== undefined ? 'empty' : null
})
const awaitingRows = computed(() => props.loading && props.data.length === 0)
const tableClass = computed(() =>
  props.title === undefined ? undefined : '[&_tr>:first-child]:pl-5 [&_tr>:last-child]:pr-5',
)
const titleColumn = computed(
  () => props.columns.find((column) => column.mobile === 'title')?.field ?? linkedField.value,
)
const valueColumn = computed(() => props.columns.find((column) => column.mobile === 'value'))
const lineColumns = computed(() => props.columns.filter((column) => column.mobile === 'line'))
const secondaryColumns = computed(() =>
  props.columns.filter((column) => column.field !== linkedField.value),
)
const statusColumn = computed<ItemsTableColumn>(() => ({
  field: 'active',
  header: t('crud.status'),
  sortable: props.statusSortable,
}))

function isMarked(item: T): boolean {
  return props.markedRow?.(item) === true
}

function isPicked(item: T): boolean {
  return props.pickedRow?.(item) === true
}

function cellValue(item: T, field: string): unknown {
  return (item as Record<string, unknown>)[field]
}

function cellClass(column: ItemsTableColumn) {
  return cn(
    column.class,
    column.align === 'end' && 'text-right',
    column.mono && 'font-mono tabular-nums',
  )
}

function isLink(column: ItemsTableColumn) {
  return props.detailRoute !== undefined && column.field === linkedField.value
}

function detailTarget(item: T) {
  return { name: props.detailRoute, params: { id: item.id } }
}

function sortIcon(field: string) {
  if (sortField.value !== field) {
    return ArrowUpDown
  }
  return sortDirection.value === 'asc' ? ArrowUp : ArrowDown
}

function ariaSort(field: string) {
  if (sortField.value !== field) {
    return 'none'
  }
  return sortDirection.value === 'asc' ? 'ascending' : 'descending'
}

function toggleSort(field: string) {
  if (sortField.value !== field) {
    sortField.value = field
    sortDirection.value = 'asc'
  } else if (sortDirection.value === 'asc') {
    sortDirection.value = 'desc'
  } else if (hasCustomDefaultSort.value) {
    sortDirection.value = 'asc'
  } else {
    sortField.value = null
    sortDirection.value = null
  }
  emit('tableSorted', {
    sortField: sortField.value ?? DEFAULT_SORT_FIELD,
    sortOrder: sortDirection.value ?? DEFAULT_SORT_DIRECTION,
  })
}
</script>

<template>
  <div class="space-y-3">
    <Card v-if="!compact" class="gap-0 overflow-hidden py-0">
      <SectionCardHeader v-if="props.title !== undefined" :title="props.title">
        <template v-if="$slots['header-actions']" #actions>
          <slot name="header-actions" />
        </template>
      </SectionCardHeader>
      <slot name="before-body" />
      <ItemsTableState
        v-if="stateKind !== null"
        :kind="stateKind"
        :message="(stateKind === 'error' ? props.errorMessage : props.emptyMessage) as string"
        @retry="emit('retry')"
      >
        <slot name="empty-action" />
      </ItemsTableState>
      <Table v-else :class="tableClass">
        <TableHeader>
          <TableRow class="group/row">
            <TableHead
              v-for="column in [...(props.showStatus ? [statusColumn] : []), ...props.columns]"
              :key="column.field"
              :aria-sort="ariaSort(column.field)"
              :class="
                cn(
                  column.align === 'end' && 'text-right',
                  column.field === 'active' && 'w-[10%]',
                  column.pinned && [PINNED_CELL, PINNED_BACKGROUND],
                )
              "
            >
              <button
                v-if="column.sortable"
                type="button"
                :class="[
                  'inline-flex items-center gap-1 uppercase',
                  sortField === column.field && 'text-foreground',
                ]"
                @click="toggleSort(column.field)"
              >
                {{ column.header }}
                <component
                  :is="sortIcon(column.field)"
                  v-if="!activeSortIconOnly || sortField === column.field"
                  :class="['size-3', sortField !== column.field && 'opacity-40']"
                />
              </button>
              <span v-else-if="column.srOnly" class="sr-only">{{ column.header }}</span>
              <slot v-else :name="`header-${column.field}`">{{ column.header }}</slot>
            </TableHead>
            <TableHead v-if="hasActions" :class="cn('w-0', PINNED_CELL, PINNED_BACKGROUND)">
              <span class="sr-only">{{ $t('items-table.columns.actions') }}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody :class="{ 'opacity-60': props.loading && props.data.length > 0 }">
          <template v-if="awaitingRows">
            <TableRow v-for="row in 3" :key="row" :aria-label="$t('items-table.state.loading')">
              <TableCell v-for="cell in columnCount" :key="cell">
                <Skeleton class="h-3.5 w-full max-w-32" />
              </TableCell>
            </TableRow>
          </template>
          <TableEmpty v-else-if="props.data.length === 0" :colspan="columnCount">
            {{ $t('items-table.state.empty') }}
          </TableEmpty>
          <template v-else>
            <TableRow
              v-for="(item, index) in props.data"
              :id="props.rowId?.(item)"
              :key="item.id"
              :class="cn('group/row cursor-pointer', isPicked(item) && 'bg-accent hover:bg-accent')"
              :tabindex="props.focusableRows ? 0 : undefined"
              :data-state="isMarked(item) ? 'selected' : undefined"
              :data-picked="isPicked(item) ? 'true' : undefined"
              @click="emit('rowSelected', { data: item, index })"
              @keydown.enter.self="emit('rowSelected', { data: item, index })"
            >
              <TableCell v-if="props.showStatus">
                <StatusBadge :active="item.active === true" :feminine="props.feminineStatus" />
              </TableCell>
              <TableCell
                v-for="column in props.columns"
                :key="column.field"
                :class="
                  cn(
                    cellClass(column),
                    column.pinned && [
                      PINNED_CELL,
                      isPicked(item) ? PINNED_PICKED_BACKGROUND : PINNED_BACKGROUND,
                    ],
                  )
                "
              >
                <TruncatedText :disabled="!column.truncate" :primary="column.field === titleColumn">
                  <RouterLink
                    v-if="isLink(column)"
                    :to="detailTarget(item)"
                    class="font-medium hover:underline"
                    @click.stop
                  >
                    <slot
                      :name="`cell-${column.field}`"
                      :item="item"
                      :value="cellValue(item, column.field)"
                    >
                      {{ cellValue(item, column.field) }}
                    </slot>
                  </RouterLink>
                  <slot
                    v-else
                    :name="`cell-${column.field}`"
                    :item="item"
                    :value="cellValue(item, column.field)"
                  >
                    {{ cellValue(item, column.field) }}
                  </slot>
                </TruncatedText>
              </TableCell>
              <TableCell
                v-if="hasActions"
                :class="
                  cn(
                    'text-right',
                    PINNED_CELL,
                    isPicked(item) ? PINNED_PICKED_BACKGROUND : PINNED_BACKGROUND,
                  )
                "
                @click.stop
              >
                <slot name="actions" :item="item" />
              </TableCell>
            </TableRow>
          </template>
        </TableBody>
      </Table>
    </Card>

    <Card
      v-else-if="compactCards"
      class="gap-0 overflow-hidden py-0"
      data-slot="items-cards"
      data-layout="compact"
    >
      <SectionCardHeader v-if="props.title !== undefined" :title="props.title">
        <template v-if="$slots['header-actions']" #actions>
          <slot name="header-actions" />
        </template>
      </SectionCardHeader>
      <slot name="before-body" />
      <ItemsTableState
        v-if="stateKind !== null"
        :kind="stateKind"
        :message="(stateKind === 'error' ? props.errorMessage : props.emptyMessage) as string"
        @retry="emit('retry')"
      >
        <slot name="empty-action" />
      </ItemsTableState>
      <slot v-if="stateKind === null" name="before-cards" />
      <template v-if="stateKind === null && awaitingRows">
        <div
          v-for="row in 3"
          :key="row"
          class="grid gap-2 border-b px-3.5 py-3 last:border-b-0"
          :aria-label="$t('items-table.state.loading')"
        >
          <Skeleton class="h-4 w-40" />
          <Skeleton class="h-3.5 w-24" />
        </div>
      </template>
      <div
        v-for="(item, index) in props.data"
        v-else-if="stateKind === null"
        :id="props.rowId?.(item)"
        :key="item.id"
        :class="
          cn(
            'grid cursor-pointer gap-1.5 border-b px-3.5 py-3 last:border-b-0',
            isMarked(item) && 'shadow-[inset_3px_0_0_var(--highlight)]',
            isPicked(item) && 'bg-accent',
          )
        "
        :tabindex="props.focusableRows ? 0 : undefined"
        :data-picked="isPicked(item) ? 'true' : undefined"
        @click="emit('rowSelected', { data: item, index })"
        @keydown.enter.self="emit('rowSelected', { data: item, index })"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex min-w-0 items-start gap-2.5 font-medium">
            <slot name="before-title" :item="item" />
            <div class="min-w-0 flex-1">
              <RouterLink
                v-if="props.detailRoute !== undefined"
                :to="detailTarget(item)"
                @click.stop
              >
                <slot
                  :name="`cell-${titleColumn}`"
                  :compact="true"
                  :item="item"
                  :value="cellValue(item, titleColumn)"
                >
                  {{ cellValue(item, titleColumn) }}
                </slot>
              </RouterLink>
              <slot
                v-else
                :name="`cell-${titleColumn}`"
                :compact="true"
                :item="item"
                :value="cellValue(item, titleColumn)"
              >
                {{ cellValue(item, titleColumn) }}
              </slot>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1" @click.stop>
            <slot
              v-if="valueColumn"
              :name="`cell-${valueColumn.field}`"
              :compact="true"
              :item="item"
              :value="cellValue(item, valueColumn.field)"
            >
              {{ cellValue(item, valueColumn.field) }}
            </slot>
            <StatusBadge
              v-if="props.compactStatus && props.showStatus"
              :active="item.active === true"
              :feminine="props.feminineStatus"
            />
            <slot name="actions" :item="item" />
          </div>
        </div>
        <div
          v-if="lineColumns.length > 0"
          class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
        >
          <span v-for="column in lineColumns" :key="column.field" :class="column.mobileClass">
            <template v-if="column.mobileLabel !== false">{{ column.header }}: </template>
            <slot
              :name="`cell-${column.field}`"
              :compact="true"
              :item="item"
              :value="cellValue(item, column.field)"
            >
              {{ cellValue(item, column.field) }}
            </slot>
          </span>
        </div>
      </div>
    </Card>

    <div v-else class="grid gap-2" data-slot="items-cards">
      <template v-if="awaitingRows">
        <Card
          v-for="row in 3"
          :key="row"
          class="gap-2 p-4"
          :aria-label="$t('items-table.state.loading')"
        >
          <Skeleton class="h-4 w-40" />
          <Skeleton class="h-3.5 w-24" />
        </Card>
      </template>
      <Card
        v-for="(item, index) in props.data"
        v-else
        :key="item.id"
        :class="
          cn(
            'cursor-pointer gap-3 p-4',
            isMarked(item) && 'shadow-[inset_3px_0_0_var(--highlight)]',
            isPicked(item) && 'bg-accent',
          )
        "
        :data-picked="isPicked(item) ? 'true' : undefined"
        @click="emit('rowSelected', { data: item, index })"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="grid min-w-0 gap-1.5">
            <RouterLink
              v-if="props.detailRoute !== undefined"
              :to="detailTarget(item)"
              class="font-medium"
              @click.stop
            >
              <slot
                :name="`cell-${linkedField}`"
                :item="item"
                :value="cellValue(item, linkedField)"
              >
                {{ cellValue(item, linkedField) }}
              </slot>
            </RouterLink>
            <span v-else class="font-medium">
              <slot
                :name="`cell-${linkedField}`"
                :item="item"
                :value="cellValue(item, linkedField)"
              >
                {{ cellValue(item, linkedField) }}
              </slot>
            </span>
            <StatusBadge
              v-if="props.showStatus"
              :active="item.active === true"
              :feminine="props.feminineStatus"
              class="w-fit"
            />
          </div>
          <div v-if="hasActions" class="-mt-1 -mr-2" @click.stop>
            <slot name="actions" :item="item" />
          </div>
        </div>
        <dl v-if="secondaryColumns.length > 0" class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div
            v-for="column in secondaryColumns"
            :key="column.field"
            :class="cn('min-w-0', column.wide && 'col-span-2')"
          >
            <dt class="text-muted-foreground text-xs">{{ column.header }}</dt>
            <dd :class="cn(column.mono && 'font-mono tabular-nums')">
              <slot
                :name="`cell-${column.field}`"
                :item="item"
                :value="cellValue(item, column.field)"
              >
                {{ cellValue(item, column.field) }}
              </slot>
            </dd>
          </div>
        </dl>
      </Card>
    </div>

    <ItemsTableFooter
      v-if="!props.hideFooter && stateKind === null && !awaitingRows"
      :total-elements="props.totalElements"
      :page-size="props.pageSize"
      :current-page="props.currentPage"
      :summary="props.summary"
      :noun="props.noun"
      @page-changed="emit('pageChanged', $event)"
    />
  </div>
</template>
