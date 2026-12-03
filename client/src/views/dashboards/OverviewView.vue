<script setup lang="ts">
import { CalendarPlus, Gauge } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SectionCard from '@/components/common/SectionCard.vue'
import FigureStrip, { type Figure } from '@/components/dashboards/FigureStrip.vue'
import FinancialFlowChart from '@/components/dashboards/FinancialFlowChart.vue'
import ReliabilityCard from '@/components/dashboards/ReliabilityCard.vue'
import ReserveCard from '@/components/dashboards/ReserveCard.vue'
import YearResultChart from '@/components/dashboards/YearResultChart.vue'
import ContextSelect from '@/components/listing/ContextSelect.vue'
import ListState from '@/components/listing/ListState.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import type { ItemsTableColumn } from '@/components/listing/itemsTable'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useClientPagination } from '@/composables/useClientPagination'
import { useServerErrors } from '@/composables/useServerErrors'
import { useOverviewStore } from '@/stores/overview'
import type { OverviewPeriod } from '@/types'
import { cutOf, formatRate, hasMovement, periodRange } from '@/utils/overview'
import { queryValue } from '@/utils/queryValue'

const route = useRoute()
const router = useRouter()
const store = useOverviewStore()
const { overview } = storeToRefs(store)
const { messages, run } = useServerErrors()
const { t, locale } = useI18n()

const currentYear = new Date().getFullYear()
const loadFailed = ref(false)
const goingToLatest = ref(false)

const requestedCut = computed(() => cutOf(queryValue(route.query.year), currentYear))

const needsLatestYear = computed(
  () =>
    overview.value !== null &&
    overview.value.years.length > 0 &&
    requestedCut.value !== 'all' &&
    !overview.value.years.includes(requestedCut.value),
)

const shownCut = computed(() => cutOf(overview.value!.cut, currentYear))
const selectedYear = computed(() => (shownCut.value === 'all' ? null : shownCut.value))

const yearChoices = computed(() => [
  ...[...overview.value!.years]
    .reverse()
    .map((year) => ({ value: String(year), label: String(year) })),
  { value: 'all', label: t('overview.all-periods') },
])

const cutLabel = computed(() =>
  shownCut.value === 'all' ? t('overview.summary.all-periods') : String(shownCut.value),
)

const untilToday = computed(() => shownCut.value !== currentYear)

const figures = computed<Figure[]>(() => [
  { key: 'revenues', label: t('overview.figures.revenues') },
  { key: 'expenses', label: t('overview.figures.expenses') },
  { key: 'result', label: t('overview.figures.result') },
  { key: 'savings-rate', label: t('overview.figures.savings-rate') },
  { key: 'red-periods', label: t('overview.figures.red-periods') },
])

const rows = computed(() =>
  overview
    .value!.periods.filter(hasMovement)
    .reverse()
    .map((period) => ({ ...period, id: period.financialPeriod.id })),
)

const pagination = useClientPagination(rows)

const columns = computed<ItemsTableColumn[]>(() => [
  { field: 'period', header: t('overview.table.period'), mobile: 'title' },
  {
    field: 'revenues',
    header: t('overview.table.revenues'),
    align: 'end',
    mobile: 'line',
    mobileLabel: false,
  },
  {
    field: 'expenses',
    header: t('overview.table.expenses'),
    align: 'end',
    mobile: 'line',
    mobileLabel: false,
  },
  { field: 'result', header: t('overview.table.result'), align: 'end', mobile: 'value' },
])

async function load() {
  pagination.reset()
  loadFailed.value = !(await run(() => store.find(requestedCut.value)))
  goingToLatest.value = !loadFailed.value && needsLatestYear.value
  if (goingToLatest.value) {
    await changeYear(String(overview.value!.years[overview.value!.years.length - 1]))
  }
}

watch(requestedCut, load, { immediate: true })

function changeYear(value: unknown) {
  const next = String(value) === String(currentYear) ? undefined : String(value)
  return router.replace({ query: { ...route.query, year: next } })
}

function rangeOf(period: OverviewPeriod) {
  const { startingAt, endingAt } = period.financialPeriod
  return periodRange(startingAt, endingAt, locale.value)
}

function openMovements(period: OverviewPeriod) {
  return router.push({
    path: '/financial/movements',
    query: { period: period.financialPeriod.id },
  })
}

function createPeriod() {
  return router.push({ name: 'financial-periods.create' })
}
</script>

<template>
  <PageContainer>
    <PageHeader :title="$t('overview.title')">
      <template v-if="overview && overview.years.length > 0" #context>
        <ContextSelect
          :label="$t('overview.year')"
          :options="yearChoices"
          :model-value="String(requestedCut)"
          @update:model-value="changeYear"
        />
      </template>
    </PageHeader>
    <ListState
      v-if="loadFailed"
      kind="error"
      entity="overview"
      :icon="Gauge"
      :message="messages[0]"
      @retry="load()"
    />
    <div v-else-if="!overview || goingToLatest" class="grid gap-5" data-slot="loading">
      <Skeleton class="h-24 w-full" />
      <div class="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton class="h-72" />
        <Skeleton class="h-72" />
      </div>
      <Skeleton class="h-56 w-full" />
    </div>
    <ListState
      v-else-if="overview.years.length === 0"
      kind="empty"
      entity="overview"
      :icon="CalendarPlus"
      :copy="{
        emptyTitle: $t('overview.empty.title'),
        emptyDescription: '',
        emptyAction: $t('overview.empty.action'),
      }"
      @create="createPeriod()"
    />
    <div v-else class="grid gap-5 *:min-w-0">
      <SectionCard :title="$t('overview.summary.title', { cut: cutLabel })" data-slot="summary">
        <FigureStrip :figures="figures">
          <template #value-revenues>
            <CurrencyDisplay :value="overview.totals.revenues" tone="income" />
          </template>
          <template #value-expenses>
            <CurrencyDisplay :value="overview.totals.expenses" tone="expense" />
          </template>
          <template v-if="overview.totals.cardToPay > 0" #note-expenses>
            <i18n-t keypath="overview.figures.card-to-pay" scope="global">
              <template #amount>
                <CurrencyDisplay :value="overview.totals.cardToPay" />
              </template>
            </i18n-t>
          </template>
          <template #value-result>
            <CurrencyDisplay
              :value="overview.totals.result"
              :signed="overview.totals.result < 0"
              glued
            />
          </template>
          <template #value-savings-rate>
            <span
              :class="[
                'font-mono tabular-nums',
                overview.totals.savingsRate !== null && overview.totals.savingsRate < 0
                  ? 'text-expense'
                  : '',
              ]"
              >{{ formatRate(overview.totals.savingsRate, locale) }}</span
            >
          </template>
          <template #value-red-periods>
            <span v-if="overview.totals.periodsWithMovement === 0" class="font-mono">—</span>
            <template v-else>
              <span class="font-mono tabular-nums">{{ overview.totals.redPeriods }}</span>
              {{ ' ' }}
              <span class="text-muted-foreground text-base font-normal">
                {{ $t('overview.figures.red-of', { count: overview.totals.periodsWithMovement }) }}
              </span>
            </template>
          </template>
        </FigureStrip>
      </SectionCard>
      <ReserveCard
        :accumulated="overview.accumulated"
        :cost-of-living="overview.costOfLiving"
        :reserve="overview.reserve"
        :until-today="untilToday"
      />
      <div class="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" data-slot="charts">
        <Card class="content-start p-5">
          <FinancialFlowChart :periods="overview.periods" />
        </Card>
        <Card class="content-start p-5">
          <YearResultChart :years="overview.resultByYear" :selected="selectedYear" />
        </Card>
      </div>
      <ItemsTable
        data-slot="periods"
        focusable-rows
        :title="$t('overview.table.title')"
        :show-status="false"
        :data="pagination.pageItems.value"
        :total-elements="rows.length"
        :noun="$t('overview.table.noun', rows.length)"
        :columns="columns"
        :current-page="pagination.currentPage.value"
        :page-size="pagination.pageSize.value"
        :empty-message="$t('overview.table.empty', { cut: cutLabel })"
        @page-changed="pagination.change"
        @row-selected="openMovements($event.data)"
      >
        <template #cell-period="{ item }">
          <span class="block break-words">{{ item.financialPeriod.name }}</span>
          <span class="text-muted-foreground block text-xs font-normal">{{ rangeOf(item) }}</span>
        </template>
        <template #cell-revenues="{ item, compact }">
          <template v-if="compact">{{ $t('overview.figures.revenues') }}: </template>
          <CurrencyDisplay :value="item.revenues" tone="income" bare />
        </template>
        <template #cell-expenses="{ item, compact }">
          <template v-if="compact">{{ $t('overview.figures.expenses') }}: </template>
          <CurrencyDisplay :value="item.expenses" tone="expense" bare />
        </template>
        <template #cell-result="{ item }">
          <span class="inline-flex items-center justify-end gap-2 font-medium">
            <Badge v-if="!item.recorded" variant="highlight">
              {{ $t('overview.provisional') }}
            </Badge>
            <CurrencyDisplay :value="item.result" :signed="item.result < 0" bare glued />
          </span>
        </template>
      </ItemsTable>
      <ReliabilityCard
        :reliability="overview.reliability"
        :cut-label="cutLabel"
        :until-today="untilToday"
      />
    </div>
  </PageContainer>
</template>
