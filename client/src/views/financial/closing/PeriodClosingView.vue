<script setup lang="ts">
import {
  ArrowRight,
  Banknote,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Lock,
  LockKeyhole,
  Plus,
} from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import SummaryCard from '@/components/common/SummaryCard.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SectionCard from '@/components/common/SectionCard.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import CloseInvoiceDialog from '@/components/invoices/CloseInvoiceDialog.vue'
import ContextSelect from '@/components/listing/ContextSelect.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import type { ItemsTableColumn } from '@/components/listing/itemsTable'
import ItemsTableState from '@/components/listing/ItemsTableState.vue'
import ListState from '@/components/listing/ListState.vue'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'
import PeriodStatusBadge from '@/components/listing/PeriodStatusBadge.vue'
import SelectionBar from '@/components/listing/SelectionBar.vue'
import BatchPaymentDialog from '@/components/movements/BatchPaymentDialog.vue'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
import InvoicePaymentBadge from '@/components/movements/InvoicePaymentBadge.vue'
import MovementPickBox from '@/components/movements/MovementPickBox.vue'
import MovementStatusBadge from '@/components/movements/MovementStatusBadge.vue'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import ClosePeriodDialog from '@/components/periods/ClosePeriodDialog.vue'
import MoveMovementDialog from '@/components/periods/MoveMovementDialog.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { useActiveCards } from '@/composables/useActiveCards'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useBatchPayment } from '@/composables/useBatchPayment'
import { useClientPagination } from '@/composables/useClientPagination'
import { useCloseClosingInvoice } from '@/composables/useCloseClosingInvoice'
import { useMovementActions } from '@/composables/useMovementActions'
import { useMovementFilterOptions } from '@/composables/useMovementFilterOptions'
import { useMovementSelection } from '@/composables/useMovementSelection'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import { usePeriodClosingStore } from '@/stores/periodClosing'
import { choicesOfPeriods } from '@/utils/choices'
import type { ClosingInvoiceView, ClosingPeriodView, MovementListView } from '@/types'
import { formatBalance } from '@/utils/money'
import { accumulatedUntil, monthOf, oldestOpen } from '@/utils/periods'
import { queryValue } from '@/utils/queryValue'

const { t, n } = useI18n()
const route = useRoute()
const router = useRouter()
const { showSuccess } = useNotification()

const store = usePeriodClosingStore()
const { accumulated, invoices, loading, loadedPeriod } = storeToRefs(store)

const options = useMovementFilterOptions()
const activeWallets = useActiveWallets()
const activeCards = useActiveCards()
const optionErrors = useServerErrors()
const loadErrors = useServerErrors()
const moveErrors = useServerErrors()
const closeErrors = useServerErrors()
const lateErrors = useServerErrors()
const stillMounted = useStillMounted()
const supportErrors = useServerErrors()

const selectedId = ref('')
const periodsLoaded = ref(false)
const closing = ref('')
const moving = ref<MovementListView | null>(null)

const loaded = computed(() => loadedPeriod.value === selectedId.value)
const summary = computed(() => (loaded.value ? store.summary : null))
const result = computed(() => (loaded.value ? store.result : null))
const pendencies = computed(() => (loaded.value ? store.pendencies : []))

const openPeriods = computed(() =>
  options.periods.value.filter((period) => period.status === 'OPEN'),
)
const selected = computed(() =>
  options.periods.value.find((period) => period.id === selectedId.value),
)
const periodChoices = computed(() =>
  choicesOfPeriods(
    t,
    options.periods.value.filter(
      (period) => period.status === 'OPEN' || period.id === selectedId.value,
    ),
  ),
)

const accumulatedValue = computed(() =>
  accumulatedUntil(accumulated.value, selected.value?.startingAt),
)

const failedPeriod = ref('')
const periodsFailed = ref(false)
const loadFailed = computed(() => !loaded.value && failedPeriod.value === selectedId.value)

async function reload() {
  if (!stillMounted()) {
    return
  }
  const id = selectedId.value
  failedPeriod.value = ''
  const read = await loadErrors.run(() => store.load(id))
  if (!read && id === selectedId.value) {
    moving.value = null
    closing.value = ''
    batch.close()
    selection.clear()
    failedPeriod.value = id
  }
  return read
}

async function reloadAfterPayment() {
  await Promise.all([reload(), activeWallets.load().catch(() => undefined)])
}

const actions = useMovementActions(reloadAfterPayment)
const closeInvoice = useCloseClosingInvoice(reload)
const pagination = useClientPagination(() => pendencies.value)
const selection = useMovementSelection(() => pagination.pageItems.value)
const batch = useBatchPayment(async (paid) => {
  paid.forEach(selection.remove)
  await reloadAfterPayment()
})

function removeFromBatch(id: string) {
  selection.remove(id)
  batch.dropRefusal(id)
}

function closeDialogs() {
  closing.value = ''
  moving.value = null
  batch.close()
  actions.closePay()
  closeInvoice.close()
}

async function choose(id: string) {
  if (!stillMounted()) {
    return
  }
  closeDialogs()
  lateErrors.clear()
  actions.clearMessages()
  batch.clearLate()
  closeInvoice.clearMessages()
  selection.clear()
  pagination.reset()
  selectedId.value = id
  if (id === '') {
    store.reset()
    await router.replace({ query: { ...route.query, period: undefined } })
    return
  }
  await router.replace({ query: { ...route.query, period: id } })
  await reload()
}

const checklist = computed(() => [
  {
    title: 'period-closing.checklist.pendencies',
    done: pendenciesDone.value,
    note: pendenciesDone.value
      ? t('period-closing.checklist.pendencies-done')
      : t('period-closing.checklist.pendencies-open', pendencies.value.length),
  },
  {
    title: 'period-closing.checklist.invoices',
    done: blockingInvoices.value === 0,
    note:
      blockingInvoices.value === 0
        ? t('period-closing.checklist.invoices-done')
        : t('period-closing.checklist.invoices-open', blockingInvoices.value),
  },
  {
    title: 'period-closing.checklist.next-period',
    done: nextPeriodDone.value,
    note: nextPeriodNote.value,
  },
])

function periodToShow(requested: string): string {
  const known = openPeriods.value.find((period) => period.id === requested)
  return known?.id ?? oldestOpen(options.periods.value)?.id ?? ''
}

function readEverything() {
  return Promise.all([
    supportErrors.run(() => Promise.all([activeWallets.load(), activeCards.load()])),
    readPeriods(),
  ])
}

onMounted(readEverything)

async function readPeriods() {
  const read = await optionErrors.run(options.loadPeriods)
  periodsFailed.value = !read
  periodsLoaded.value = read
  if (read) {
    await choose(periodToShow(queryValue(route.query.period)))
  }
}

const closingPath = route.path

watch(
  () => queryValue(route.query.period),
  (requested) => {
    if (!periodsLoaded.value || route.path !== closingPath || requested === selectedId.value) {
      return
    }
    return choose(periodToShow(requested))
  },
)

const noNextPeriod = computed(() => summary.value != null && summary.value.nextOpenPeriod == null)
const pendenciesDone = computed(() => pendencies.value.length === 0)
const blockingInvoices = computed(() => summary.value!.openInvoices.length)
const nextPeriodDone = computed(() => !noNextPeriod.value || pendenciesDone.value)
const nextPeriodNote = computed(() => {
  if (!noNextPeriod.value) {
    return summary.value?.nextOpenPeriod?.name
  }
  return pendenciesDone.value
    ? t('period-closing.checklist.next-period-unneeded')
    : t('period-closing.checklist.next-period-missing')
})
const ready = computed(
  () => selected.value?.status === 'OPEN' && summary.value?.canClose === true && !loading.value,
)

const pendencyColumns = computed<ItemsTableColumn[]>(() => [
  { field: 'select', header: t('movement.selection.select-all'), class: 'w-10', mobile: 'hide' },
  {
    field: 'name',
    header: t('period-closing.pendencies.movement'),
    class: 'whitespace-normal',
    mobile: 'title',
  },
  {
    field: 'dueDate',
    header: t('period-closing.pendencies.due-date'),
    class: 'whitespace-normal',
    mobile: 'line',
    mobileLabel: false,
  },
  {
    field: 'value',
    header: t('period-closing.pendencies.value'),
    align: 'end',
    mobile: 'value',
  },
  {
    field: 'tasks',
    header: t('period-closing.pendencies.actions'),
    align: 'end',
    class: 'w-px',
    mobile: 'line',
    mobileLabel: false,
    mobileClass: 'w-full',
  },
])

function toneOf(movement: MovementListView) {
  return movement.type === 'INCOME' ? 'income' : 'expense'
}

function openMove(movement: MovementListView) {
  lateErrors.clear()
  moveErrors.messages.value = []
  moving.value = movement
}

function openClosing() {
  closeErrors.clear()
  lateErrors.clear()
  closing.value = selectedId.value
}

function payLabel(movement: MovementListView) {
  return t(movement.type === 'INCOME' ? 'movement.actions.receive' : 'movement.actions.pay')
}

function openMovement(movement: MovementListView) {
  return router.push({ name: 'movements.detail', params: { id: movement.id } })
}

function openPay(movement: MovementListView) {
  actions.openPay({
    id: movement.id,
    name: movement.name,
    type: movement.type,
    value: movement.value,
    estimated: movement.estimated,
    invoicePayment: movement.invoicePayment,
  })
}

async function move(movement: { id: string; name: string }, target: ClosingPeriodView) {
  const isOpen = () => moving.value?.id === movement.id
  moveErrors.clear()
  try {
    await store.move(movement.id, target.id)
  } catch (error) {
    if (stillMounted()) {
      const failure = () => Promise.reject(error)
      await (isOpen() ? moveErrors.run(failure) : lateErrors.run(failure, movement.name))
    }
    return
  }
  if (isOpen()) {
    moving.value = null
  }
  selection.remove(movement.id)
  showSuccess('period-closing.toast.moved', 'period-closing.toast.moved-detail', true, {
    name: movement.name,
    period: target.name,
  })
  await reload()
}

function invoiceNote(invoice: ClosingInvoiceView) {
  if (invoice.status === 'OPEN') {
    return invoice.purchaseCount > 0 ? 'blocking' : 'empty'
  }
  return invoice.status === 'CLOSED' ? 'payment' : 'paid'
}

function openCloseInvoice(invoice: ClosingInvoiceView) {
  return closeInvoice.open(invoice, selected.value!)
}

async function closePeriod() {
  const period = selected.value!
  closeErrors.clear()
  let recordedResult: number
  try {
    recordedResult = (await store.close(period.id)).result
  } catch (error) {
    if (stillMounted()) {
      const failure = () => Promise.reject(error)
      await (closing.value === period.id
        ? closeErrors.run(failure)
        : lateErrors.run(failure, period.name))
    }
    return
  }
  const dialogKept = closing.value === period.id
  if (dialogKept) {
    closing.value = ''
  }
  showSuccess('period-closing.toast.closed', 'period-closing.toast.closed-detail', true, {
    name: period.name,
    result: formatBalance(n, recordedResult),
  })
  if (!stillMounted()) {
    return
  }
  await optionErrors.run(options.loadPeriods)
  if (dialogKept && selectedId.value === period.id) {
    await choose(oldestOpen(options.periods.value)?.id ?? '')
  } else {
    await reload()
  }
}

function createPeriod() {
  return router.push({ name: 'financial-periods.create' })
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader
      :title="
        selected
          ? $t('period-closing.title-of', { name: selected.name })
          : $t('period-closing.title')
      "
      :description="$t('period-closing.description')"
    >
      <template #context>
        <ContextSelect
          :label="$t('period-closing.period')"
          :options="periodChoices"
          :model-value="selectedId"
          @update:model-value="choose"
        />
      </template>
      <template v-if="selected" #badge>
        <PeriodStatusBadge :status="selected.status" :expired="selected.expired" />
      </template>
    </PageHeader>
    <ServerErrorAlert
      :messages="[
        ...(periodsFailed ? [] : [...optionErrors.messages.value, ...supportErrors.messages.value]),
        ...actions.messages.value,
        ...closeInvoice.messages.value,
        ...lateErrors.messages.value,
        ...batch.lateMessages.value,
      ]"
    />
    <Card v-if="periodsFailed" class="gap-0 py-0">
      <ItemsTableState
        kind="error"
        :message="optionErrors.messages.value[0] ?? $t('crud.list.error.description')"
        @retry="readEverything"
      />
    </Card>
    <ListState
      v-else-if="periodsLoaded && !selected && openPeriods.length === 0"
      kind="empty"
      entity="period-closing"
      :icon="LockKeyhole"
      data-slot="no-period"
      :copy="{
        emptyTitle: $t('period-closing.empty.title'),
        emptyDescription: '',
        emptyAction: $t('period-closing.empty.create'),
      }"
      @create="createPeriod()"
    />
    <Card v-else-if="selected && loadFailed" class="gap-0 py-0">
      <ItemsTableState
        kind="error"
        :message="loadErrors.messages.value[0] ?? $t('crud.list.error.description')"
        @retry="reload"
      />
    </Card>
    <div
      v-else-if="selected"
      class="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"
    >
      <div class="grid grid-cols-1 gap-5 *:min-w-0">
        <section v-if="result && accumulated" data-slot="summary">
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4 *:min-w-0">
            <SummaryCard
              :label="$t('period-closing.summary.revenues')"
              :value="result.revenues"
              tone="income"
            />
            <SummaryCard
              :label="$t('period-closing.summary.expenses')"
              :value="result.expenses"
              tone="expense"
            />
            <SummaryCard
              :label="$t('period-closing.summary.result')"
              :value="result.result"
              :signed="result.result < 0"
              glued
              :note="$t('period-closing.summary.result-note')"
            />
            <SummaryCard
              :label="$t('period-closing.summary.accumulated')"
              :value="accumulatedValue"
              :signed="accumulatedValue < 0"
              glued
              :note="$t('period-closing.summary.accumulated-note')"
            />
          </div>
        </section>
        <ItemsTable
          data-slot="pendencies"
          :title="$t('period-closing.pendencies.title')"
          :show-status="false"
          :data="pagination.pageItems.value"
          :total-elements="pendencies.length"
          :noun="$t('period-closing.pendencies.noun', pendencies.length)"
          :columns="pendencyColumns"
          :loading="loading"
          :current-page="pagination.currentPage.value"
          :page-size="pagination.pageSize.value"
          :marked-row="() => true"
          :picked-row="(movement) => selection.isPicked(movement.id)"
          :empty-message="summary ? $t('period-closing.pendencies.none-title') : undefined"
          @page-changed="pagination.change"
          @row-selected="openMovement($event.data)"
        >
          <template #header-actions>
            <Badge v-if="!pendenciesDone" variant="highlight" data-slot="remaining">
              {{ $t('period-closing.pendencies.remaining', pendencies.length) }}
            </Badge>
            <Badge v-else-if="summary" variant="approved" data-slot="resolved">
              {{ $t('period-closing.pendencies.resolved') }}
            </Badge>
          </template>
          <template #before-body>
            <div v-if="noNextPeriod && !pendenciesDone" class="p-5 pb-0">
              <Alert variant="destructive" data-slot="no-next-period">
                <CircleAlert />
                <AlertTitle>
                  {{ $t('period-closing.pendencies.no-next', { name: selected?.name }) }}
                </AlertTitle>
                <AlertDescription class="grid gap-2">
                  {{ $t('period-closing.pendencies.no-next-hint') }}
                  <span class="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" @click="createPeriod()">
                      <Plus />{{ $t('period-closing.pendencies.create-period') }}
                    </Button>
                  </span>
                </AlertDescription>
              </Alert>
            </div>
          </template>
          <template #before-cards>
            <div
              class="text-muted-foreground border-border flex items-center gap-2.5 border-b px-3.5 py-2 text-xs"
              data-slot="select-all"
            >
              <Checkbox
                :model-value="selection.headerState.value"
                :disabled="selection.eligible.value.length === 0"
                :aria-label="$t('movement.selection.select-all')"
                @update:model-value="selection.toggleAll()"
              />
              {{ $t('movement.selection.select-all') }}
            </div>
          </template>
          <template #before-title="{ item }">
            <MovementPickBox
              :movement="item"
              :picked="selection.isPicked(item.id)"
              class="mt-0.5"
              @toggle="selection.toggle(item)"
            />
          </template>
          <template #header-select>
            <Checkbox
              :model-value="selection.headerState.value"
              :disabled="selection.eligible.value.length === 0"
              :aria-label="$t('movement.selection.select-all')"
              @update:model-value="selection.toggleAll()"
            />
          </template>
          <template #cell-select="{ item }">
            <MovementPickBox
              :movement="item"
              :picked="selection.isPicked(item.id)"
              @toggle="selection.toggle(item)"
            />
          </template>
          <template #cell-name="{ item, compact }">
            <span class="inline-flex flex-wrap items-center gap-2">
              <template v-if="compact">{{ item.name }}</template>
              <RouterLink
                v-else
                :to="{ name: 'movements.detail', params: { id: item.id } }"
                class="font-medium hover:underline"
                @click.stop
              >
                {{ item.name }}
              </RouterLink>
              <InvoicePaymentBadge v-if="item.invoicePayment" />
              <EstimatedBadge v-if="item.estimated" />
            </span>
          </template>
          <template #cell-dueDate="{ item, compact }">
            <span class="inline-flex flex-wrap items-center gap-x-2">
              <template v-if="compact">{{ $t('period-closing.pendencies.due-on') }}</template>
              <DateTimeDisplay
                fix-time
                :value="item.dueDate"
                :class="compact ? undefined : 'font-mono tabular-nums'"
              />
              <MovementStatusBadge
                v-if="item.overdue"
                status="OPEN"
                overdue
                :due-date="item.dueDate"
              />
            </span>
          </template>
          <template #cell-value="{ item }">
            <CurrencyDisplay :value="item.value" :tone="toneOf(item)" bare />
          </template>
          <template #cell-tasks="{ item, compact }">
            <span :class="['grid grid-cols-2 gap-2', compact ? 'w-full' : 'ml-auto w-max']">
              <Button type="button" size="sm" variant="outline" @click.stop="openPay(item)">
                <Banknote />
                <span
                  class="grid justify-items-center before:invisible before:col-start-1 before:row-start-1 before:h-0 before:overflow-hidden before:content-[attr(data-pay)] after:invisible after:col-start-1 after:row-start-1 after:h-0 after:overflow-hidden after:content-[attr(data-receive)]"
                  :data-pay="$t('movement.actions.pay')"
                  :data-receive="$t('movement.actions.receive')"
                  ><span class="col-start-1 row-start-1">{{ payLabel(item) }}</span></span
                >
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                :disabled="noNextPeriod"
                :title="noNextPeriod ? $t('period-closing.pendencies.move-disabled') : undefined"
                @click.stop="openMove(item)"
              >
                <ArrowRight />{{ $t('period-closing.pendencies.move') }}
              </Button>
            </span>
          </template>
        </ItemsTable>
        <SelectionBar
          v-if="selection.selectedMovements.value.length > 0"
          :expenses="selection.expenses.value"
          :incomes="selection.incomes.value"
          :total="selection.total.value"
          :loading="loading || batch.loading.value"
          @clear="selection.clear()"
          @pay="batch.openDialog(selection.selectedMovements.value.map(({ id }) => id))"
        />
        <SectionCard :title="$t('period-closing.invoices.title')" data-slot="invoices">
          <div v-if="!summary" class="grid gap-3 px-5 py-4" data-slot="invoices-loading">
            <Skeleton v-for="line in 2" :key="line" class="h-10" />
          </div>
          <ListStateCompact
            v-else-if="invoices.length === 0"
            data-slot="no-invoices"
            :message="$t('period-closing.invoices.none')"
          />
          <ul v-else class="divide-y">
            <li
              v-for="invoice in invoices"
              :key="invoice.id"
              class="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
            >
              <div class="grid min-w-0 gap-0.5">
                <span class="font-medium">
                  {{ invoice.card.name }}
                  <span class="text-muted-foreground font-mono text-xs"
                    >••{{ invoice.card.lastFourDigits }}</span
                  >
                </span>
                <span class="text-muted-foreground text-xs">
                  {{ $t('period-closing.invoices.purchases', invoice.purchaseCount) }} ·
                  {{ $t(`credit-card-invoice.status.${invoice.status}`) }}
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-3">
                <Badge
                  v-if="invoiceNote(invoice) === 'blocking'"
                  variant="highlight"
                  data-note="blocking"
                >
                  <Lock />{{ $t('period-closing.invoices.note.blocking') }}
                </Badge>
                <Badge
                  v-else-if="invoiceNote(invoice) === 'paid'"
                  variant="approved"
                  data-note="paid"
                >
                  {{ $t('period-closing.invoices.note.paid') }}
                </Badge>
                <Badge v-else variant="neutral" :data-note="invoiceNote(invoice)">
                  {{ $t(`period-closing.invoices.note.${invoiceNote(invoice)}`) }}
                </Badge>
                <CurrencyDisplay :value="invoice.value" :signed="invoice.value < 0" bare />
                <Button
                  v-if="invoiceNote(invoice) === 'blocking'"
                  type="button"
                  size="sm"
                  variant="outline"
                  @click="openCloseInvoice(invoice)"
                >
                  <Lock />{{ $t('period-closing.invoices.close') }}
                </Button>
              </div>
            </li>
          </ul>
        </SectionCard>
      </div>
      <Card class="content-start gap-4 p-4 xl:sticky xl:top-0" data-slot="checklist">
        <p class="text-muted-foreground text-[11px] font-medium tracking-wider uppercase">
          {{ $t('period-closing.checklist.title') }}
        </p>
        <ul v-if="summary" class="grid gap-3">
          <li
            v-for="item in checklist"
            :key="item.title"
            class="flex gap-2.5"
            :data-done="item.done"
          >
            <CircleCheck v-if="item.done" class="text-income mt-0.5 size-4 shrink-0" />
            <CircleDashed v-else class="text-highlight-foreground mt-0.5 size-4 shrink-0" />
            <span class="grid gap-0.5">
              <span :class="['text-sm', !item.done && 'font-medium']">{{ $t(item.title) }}</span>
              <span class="text-muted-foreground text-xs">{{ item.note }}</span>
            </span>
          </li>
        </ul>
        <div class="border-t pt-4">
          <Button type="button" class="w-full" :disabled="!ready" @click="openClosing()">
            <Lock />{{ $t('period-closing.checklist.close', { name: monthOf(selected?.name) }) }}
          </Button>
        </div>
      </Card>
    </div>
    <MoveMovementDialog
      :movement="moving"
      :targets="summary?.targetPeriods ?? []"
      :suggested="summary?.nextOpenPeriod ?? null"
      :loading="loading"
      :messages="moveErrors.messages.value"
      @close="moving = null"
      @confirm="move"
    />
    <ClosePeriodDialog
      :open="closing !== ''"
      :name="selected?.name ?? ''"
      :result="result"
      :loading="loading"
      :messages="closeErrors.messages.value"
      @close="closing = ''"
      @confirm="closePeriod()"
    />
    <PayMovementDialog
      :movement="actions.payTarget.value"
      :wallets="activeWallets.wallets.value"
      :cards="activeCards.cards.value"
      :loading="loading"
      :balance-of="activeWallets.balanceOf"
      :messages="actions.payMessages.value"
      @close="actions.closePay()"
      @pay="actions.pay"
    />
    <BatchPaymentDialog
      :open="batch.open.value"
      :movements="selection.selectedMovements.value"
      :wallets="activeWallets.wallets.value"
      :cards="activeCards.cards.value"
      :loading="loading || batch.loading.value"
      :balance-of="activeWallets.balanceOf"
      :messages="batch.messages.value"
      :refusals="batch.refusals.value"
      @close="batch.close()"
      @remove="removeFromBatch"
      @pay="batch.payAll"
    />
    <CloseInvoiceDialog
      :open="closeInvoice.target.value !== null"
      :title="
        $t('credit-card-invoice.close.title', {
          period: closeInvoice.target.value?.period.name,
          card: closeInvoice.target.value?.invoice.card.name,
        })
      "
      :purchases="closeInvoice.purchases.value"
      :value="closeInvoice.target.value?.invoice.value ?? 0"
      :due-date="closeInvoice.dueDate.value"
      :wallet-name="closeInvoice.card.value?.wallet?.name ?? null"
      :loading="loading"
      :messages="closeInvoice.closeMessages.value"
      @close="closeInvoice.close()"
      @confirm="closeInvoice.confirm()"
    />
  </PageContainer>
</template>
