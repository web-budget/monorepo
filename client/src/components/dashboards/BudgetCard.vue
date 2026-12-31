<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import { computed } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import SectionCard from '@/components/common/SectionCard.vue'
import MeterBar from '@/components/dashboards/MeterBar.vue'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCompact } from '@/composables/useCompact'
import type { PeriodBudgetLine } from '@/types'
import { goalPercentage, goalSignal, meterWidth } from '@/utils/goalSignal'
import { budgetRows, hasSuggestions, type BudgetRow, type BudgetTab } from '@/utils/periodDashboard'

const props = defineProps<{ lines: PeriodBudgetLine[]; tab: BudgetTab }>()

const emit = defineEmits<{ 'update:tab': [tab: BudgetTab] }>()

const TABS: BudgetTab[] = ['expense', 'income']

const compact = useCompact()

const rows = computed(() => budgetRows(props.lines, props.tab))

const withSuggestion = computed(() => hasSuggestions(props.lines))

function budgetOf(row: BudgetRow): number | null {
  return row.figures.budget !== null && row.figures.budget > 0 ? row.figures.budget : null
}

function percentageOf(row: BudgetRow): number {
  return Math.max(0, Math.round(goalPercentage(row.figures.used, budgetOf(row)!)))
}

function signalOf(row: BudgetRow) {
  return goalSignal(props.tab, row.figures.used, budgetOf(row)!)
}

function overspent(row: BudgetRow): boolean {
  return props.tab === 'expense' && budgetOf(row) !== null && row.figures.used > budgetOf(row)!
}
</script>

<template>
  <SectionCard :title="$t('period-dashboard.budget.title')" controls data-slot="budget">
    <template #actions>
      <div
        class="bg-muted inline-flex h-9 items-center gap-0.5 rounded-md p-1 max-md:w-full max-md:basis-full"
        role="group"
        :aria-label="$t('period-dashboard.budget.tabs')"
      >
        <button
          v-for="option in TABS"
          :key="option"
          type="button"
          :aria-pressed="tab === option"
          class="text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs inline-flex h-7 items-center justify-center rounded-sm px-3 text-sm font-medium transition-colors max-md:flex-1"
          @click="emit('update:tab', option)"
        >
          {{ $t(`period-dashboard.budget.${option}`) }}
        </button>
      </div>
    </template>
    <ListStateCompact
      v-if="rows.length === 0"
      data-slot="budget-empty"
      :message="$t(`period-dashboard.budget.${tab}-empty`)"
    />
    <Table v-else-if="!compact" data-slot="budget-table">
      <TableHeader>
        <TableRow>
          <TableHead>{{ $t('period-dashboard.budget.cost-center') }}</TableHead>
          <TableHead class="text-right">{{ $t('period-dashboard.budget.budget') }}</TableHead>
          <TableHead class="text-right">{{ $t(`period-dashboard.budget.${tab}-used`) }}</TableHead>
          <TableHead class="text-right">{{ $t(`period-dashboard.budget.${tab}-share`) }}</TableHead>
          <TableHead v-if="withSuggestion" class="text-right">{{
            $t('period-dashboard.budget.suggested')
          }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="row in rows" :key="row.id" data-slot="budget-row">
          <TableCell>
            <span class="flex items-center gap-1.5" :style="{ paddingLeft: `${row.depth * 20}px` }">
              <ChevronDown v-if="row.hasChildren" class="text-muted-foreground size-3.5" />
              <span v-else class="inline-block w-3.5" />
              <span
                v-if="row.direct"
                class="text-muted-foreground italic"
                data-slot="direct-label"
                >{{ $t('period-dashboard.budget.direct', { name: row.name }) }}</span
              >
              <span v-else :class="row.depth === 0 && 'font-medium'">{{ row.name }}</span>
              <Badge v-if="overspent(row)" variant="blocked" data-slot="overspent">{{
                $t('period-dashboard.budget.overspent')
              }}</Badge>
            </span>
          </TableCell>
          <TableCell class="text-right" data-slot="budget-value">
            <CurrencyDisplay v-if="budgetOf(row) !== null" :value="budgetOf(row)" bare />
            <span v-else class="text-muted-foreground font-mono text-[13px]">---</span>
          </TableCell>
          <TableCell class="text-right" data-slot="used-value">
            <CurrencyDisplay
              :class="row.direct && 'text-muted-foreground'"
              :value="row.figures.used"
              :signed="row.figures.used < 0"
              bare
            />
          </TableCell>
          <TableCell class="text-right" data-slot="share-value">
            <span v-if="budgetOf(row) !== null" class="flex items-center justify-end gap-2.5">
              <MeterBar
                class="w-24"
                :width="meterWidth(row.figures.used, budgetOf(row)!)"
                :signal="signalOf(row)"
                :label="`${row.name}: ${percentageOf(row)}%`"
              />
              <span class="w-11 text-right font-mono text-[13px] tabular-nums"
                >{{ percentageOf(row) }}%</span
              >
            </span>
            <span v-else class="text-muted-foreground font-mono text-[13px]">---</span>
          </TableCell>
          <TableCell v-if="withSuggestion" class="text-right" data-slot="suggested-value">
            <CurrencyDisplay
              v-if="row.figures.suggested !== null"
              class="text-muted-foreground"
              :value="row.figures.suggested"
              bare
            />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <div v-else data-slot="budget-cards">
      <div
        v-for="row in rows"
        :key="row.id"
        class="border-border grid gap-1.5 border-b px-3.5 py-3 last:border-b-0"
        data-slot="budget-card"
      >
        <div class="flex items-start justify-between gap-3">
          <span
            class="flex min-w-0 flex-wrap items-center gap-1.5"
            :style="{ paddingLeft: `${row.depth * 14}px` }"
          >
            <span v-if="row.direct" class="text-muted-foreground italic" data-slot="direct-label">{{
              $t('period-dashboard.budget.direct', { name: row.name })
            }}</span>
            <span v-else :class="row.depth === 0 && 'font-medium'">{{ row.name }}</span>
            <Badge v-if="overspent(row)" variant="blocked" data-slot="overspent">{{
              $t('period-dashboard.budget.overspent')
            }}</Badge>
          </span>
          <CurrencyDisplay
            :class="['shrink-0', row.direct && 'text-muted-foreground']"
            :value="row.figures.used"
            :signed="row.figures.used < 0"
            bare
          />
        </div>
        <div
          v-if="budgetOf(row) !== null"
          class="flex items-center gap-2.5"
          :style="{ paddingLeft: `${row.depth * 14}px` }"
        >
          <MeterBar
            class="flex-1"
            :width="meterWidth(row.figures.used, budgetOf(row)!)"
            :signal="signalOf(row)"
            :label="`${row.name}: ${percentageOf(row)}%`"
          />
          <span class="text-muted-foreground font-mono text-xs"
            >{{ percentageOf(row) }}% {{ $t('period-dashboard.budget.of') }}
            <CurrencyDisplay :value="budgetOf(row)" bare
          /></span>
        </div>
        <div
          v-else
          class="text-muted-foreground font-mono text-xs"
          :style="{ paddingLeft: `${row.depth * 14}px` }"
          data-slot="no-budget"
        >
          ---
        </div>
        <div
          v-if="row.figures.suggested !== null"
          class="text-muted-foreground text-xs"
          :style="{ paddingLeft: `${row.depth * 14}px` }"
          data-slot="suggested-card"
        >
          {{ $t('period-dashboard.budget.suggested-short') }}
          <CurrencyDisplay :value="row.figures.suggested" bare />
        </div>
      </div>
    </div>
  </SectionCard>
</template>
