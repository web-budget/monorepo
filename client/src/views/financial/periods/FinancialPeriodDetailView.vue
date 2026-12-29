<script setup lang="ts">
import { Lock, LockOpen, ReceiptText, Trash2 } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import DetailCard from '@/components/common/DetailCard.vue'
import DetailField from '@/components/common/DetailField.vue'
import DetailSection from '@/components/common/DetailSection.vue'
import PeriodStatusBadge from '@/components/listing/PeriodStatusBadge.vue'
import DeletePeriodDialog from '@/components/periods/DeletePeriodDialog.vue'
import ReopenPeriodDialog from '@/components/periods/ReopenPeriodDialog.vue'
import { Button } from '@/components/ui/button'
import { useCrudDetail } from '@/composables/useCrudDetail'
import { useDeletePeriod } from '@/composables/useDeletePeriod'
import { useReopenPeriod } from '@/composables/useReopenPeriod'
import { useServerErrors } from '@/composables/useServerErrors'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'
import type { FinancialPeriodResultView } from '@/types'

const props = defineProps<{ id: string }>()

const store = useFinancialPeriodsStore()
const { financialPeriod } = storeToRefs(store)

const { messages, changeToList } = useCrudDetail({
  routeName: 'financial-periods',
  entity: 'financial-period',
  id: () => props.id,
  name: () => financialPeriod.value?.name,
  findOne: store.findOne,
  remove: store.remove,
})

const resultErrors = useServerErrors()
const countErrors = useServerErrors()
const reloadErrors = useServerErrors()
const periodResult = ref<FinancialPeriodResultView>()
const movementCounts = ref<{ launched: number; open: number; paid: number }>()

const router = useRouter()

const extraMessages = computed(() => [
  ...new Set([...resultErrors.messages.value, ...countErrors.messages.value]),
])

function loadExtras() {
  return Promise.all([
    resultErrors.run(async () => {
      periodResult.value = await store.findResult(props.id)
    }),
    countErrors.run(async () => {
      movementCounts.value = await store.findMovementCounts(props.id)
    }),
  ])
}

async function reload() {
  await reloadErrors.run(() => store.findOne(props.id))
  await loadExtras()
}

const reopening = useReopenPeriod(reload)
const deletion = useDeletePeriod(changeToList)

const movementsRoute = computed(() => ({
  path: '/financial/movements',
  query: { period: props.id },
}))

function closePeriod() {
  return router.push({ name: 'closing', query: { period: props.id } })
}

function viewMovements() {
  return router.push(movementsRoute.value)
}

function viewImports() {
  return router.push({ path: '/financial/imports', query: { period: props.id, status: 'SAVED' } })
}

onMounted(loadExtras)
</script>

<template>
  <DetailCard
    :title="financialPeriod?.name ?? $t('financial-period.form.detailing')"
    :loaded="Boolean(financialPeriod)"
    :back="{ name: 'financial-periods' }"
    :messages="[
      ...messages,
      ...reloadErrors.messages.value,
      ...deletion.lateMessages.value,
      ...reopening.lateMessages.value,
      ...(financialPeriod ? extraMessages : []),
    ]"
    readonly
  >
    <template v-if="financialPeriod" #badge>
      <PeriodStatusBadge :status="financialPeriod.status" :expired="financialPeriod.expired" />
    </template>
    <template v-if="financialPeriod" #footer>
      <Button as-child type="button" variant="outline">
        <RouterLink :to="movementsRoute">
          <ReceiptText />{{ $t('financial-period.actions.view-movements') }}
        </RouterLink>
      </Button>
      <Button
        v-if="financialPeriod.status === 'OPEN'"
        type="button"
        variant="outline"
        @click="closePeriod()"
      >
        <Lock />{{ $t('period-closing.actions.close') }}
      </Button>
      <Button
        v-else-if="financialPeriod.reopenable"
        type="button"
        variant="outline"
        @click="reopening.open(financialPeriod)"
      >
        <LockOpen />{{ $t('period-closing.actions.reopen') }}
      </Button>
      <span
        v-if="financialPeriod.status === 'OPEN'"
        class="inline-flex"
        :title="financialPeriod.latest ? undefined : $t('financial-period.remove.only-latest-hint')"
      >
        <Button
          type="button"
          variant="outline"
          class="text-destructive hover:text-destructive"
          :disabled="!financialPeriod.latest || !movementCounts"
          @click="deletion.open(financialPeriod)"
        >
          <Trash2 />{{ $t('crud.actions.remove') }}
          <span v-if="!financialPeriod.latest" class="text-xs font-normal">
            {{ $t('financial-period.remove.only-latest') }}
          </span>
        </Button>
      </span>
    </template>
    <template v-if="financialPeriod">
      <DetailSection
        :title="$t('financial-period.sections.identification')"
        columns="md:grid-cols-3"
      >
        <DetailField :label="$t('financial-period.form.name')" :value="financialPeriod.name" />
        <DetailField :label="$t('financial-period.form.status')">
          <PeriodStatusBadge :status="financialPeriod.status" :expired="financialPeriod.expired" />
        </DetailField>
        <DetailField :label="$t('financial-period.table-columns.starting-at')" mono>
          <DateTimeDisplay fix-time :value="financialPeriod.startingAt" />
        </DetailField>
        <DetailField :label="$t('financial-period.table-columns.ending-at')" mono>
          <DateTimeDisplay fix-time :value="financialPeriod.endingAt" />
        </DetailField>
        <DetailField :label="$t('financial-period.form.revenues-goal')" mono>
          <CurrencyDisplay :value="financialPeriod.revenuesGoal ?? null" zero-if-null />
        </DetailField>
        <DetailField :label="$t('financial-period.form.expenses-goal')" mono>
          <CurrencyDisplay :value="financialPeriod.expensesGoal ?? null" zero-if-null />
        </DetailField>
      </DetailSection>
      <DetailSection
        v-if="periodResult"
        :title="
          $t(
            financialPeriod.status === 'OPEN'
              ? 'financial-period.sections.result'
              : 'financial-period.sections.result-closed',
          )
        "
        columns="md:grid-cols-3"
      >
        <DetailField :label="$t('financial-period.result.revenues')">
          <CurrencyDisplay :value="periodResult.revenues" zero-if-null />
        </DetailField>
        <DetailField :label="$t('financial-period.result.expenses')">
          <CurrencyDisplay :value="periodResult.expenses" zero-if-null />
        </DetailField>
        <DetailField :label="$t('financial-period.result.result')">
          <CurrencyDisplay
            :value="periodResult.result"
            :signed="periodResult.result < 0"
            glued
            zero-if-null
            class="text-base font-semibold"
          />
        </DetailField>
      </DetailSection>
      <DetailSection
        v-if="movementCounts"
        :title="$t('financial-period.sections.movements')"
        columns="md:grid-cols-3"
      >
        <DetailField
          :label="$t('financial-period.detail.launched')"
          :value="movementCounts.launched"
          mono
        />
        <DetailField
          :label="$t('financial-period.detail.open')"
          :value="movementCounts.open"
          mono
        />
        <DetailField
          :label="$t('financial-period.detail.paid')"
          :value="movementCounts.paid"
          mono
        />
      </DetailSection>
    </template>
  </DetailCard>
  <ReopenPeriodDialog
    :period="reopening.target.value"
    :loading="reopening.loading.value"
    :messages="reopening.messages.value"
    @close="reopening.close()"
    @confirm="reopening.confirm()"
  />
  <DeletePeriodDialog
    :period="deletion.target.value"
    :launched="movementCounts?.launched ?? 0"
    :undoable-imports="financialPeriod?.undoableImports ?? 0"
    :loading="deletion.loading.value"
    :messages="deletion.messages.value"
    :refused="deletion.refused.value"
    @close="deletion.close()"
    @confirm="deletion.confirm()"
    @view-movements="viewMovements()"
    @view-imports="viewImports()"
  />
</template>
