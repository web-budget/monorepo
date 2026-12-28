<script setup lang="ts">
import {
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCheck,
  ScrollText,
  TriangleAlert,
} from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentFormDialog from '@/components/compartments/CompartmentFormDialog.vue'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import CompartmentsCard from '@/components/compartments/CompartmentsCard.vue'
import DeleteCompartmentDialog from '@/components/compartments/DeleteCompartmentDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import DetailField from '@/components/common/DetailField.vue'
import DetailSection from '@/components/common/DetailSection.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import ReconciliationHistory from '@/components/wallets/ReconciliationHistory.vue'
import { useCompartmentActions } from '@/composables/useCompartmentActions'
import { useReconciliation } from '@/composables/useReconciliation'
import { useReconciliationHistory } from '@/composables/useReconciliationHistory'
import { useServerErrors } from '@/composables/useServerErrors'
import { useCompartmentsStore } from '@/stores/compartments'
import type { WalletBalanceView } from '@/types'
import { bareAmount } from '@/utils/reconciliation'
import { typeKey } from '@/utils/typeLabels'
import { formatDayMonth, formatFullDate, uncoveredInvoices } from '@/utils/walletBalances'

const props = defineProps<{ id: string }>()

const { n } = useI18n()
const router = useRouter()

const wallet = ref<WalletBalanceView | null>(null)

const compartmentsStore = useCompartmentsStore()
const { compartments } = storeToRefs(compartmentsStore)

const reloadErrors = useServerErrors()

async function loadWallet() {
  wallet.value = await walletBalancesApi.findById(props.id)
}

async function reload() {
  await reloadErrors.run(() => Promise.all([loadWallet(), compartmentsStore.findAll(props.id)]))
}

const actions = useCompartmentActions({
  walletId: () => props.id,
  walletName: () => wallet.value!.name,
  reload,
})

onMounted(reload)

function openHistory(compartmentId: string) {
  return router.push({
    name: 'balances.compartments.detail',
    params: { id: props.id, compartmentId },
  })
}

const history = useReconciliationHistory(() => props.id)

const pageHistoryMessages = computed(() =>
  history.failed.value && history.total.value === 0 ? [] : history.messages.value,
)

const reconciliation = useReconciliation(() =>
  Promise.all([reloadErrors.run(loadWallet), history.restart()]),
)

const hasCompartments = computed(() => wallet.value!.compartmentCount > 0)
const freeShare = computed(() => {
  const current = wallet.value!
  if (current.totalBalance <= 0) {
    return 0
  }
  return (Math.max(0, current.currentBalance) / current.totalBalance) * 100
})
const uncovered = computed(() => uncoveredInvoices(wallet.value!))
const canWithdraw = computed(() => wallet.value!.active && hasCompartments.value)

const lastReconciliation = computed(() => {
  const last = wallet.value?.lastReconciliation
  if (last == null) {
    return null
  }
  return {
    createdOn: last.createdOn,
    text: `wallet.reconciliation.last-${last.difference > 0 ? 'credit' : 'debit'}`,
    amount: bareAmount(last.difference, n),
  }
})

function accountLine(current: WalletBalanceView) {
  return [current.agency, current.number].filter(Boolean).join(' / ')
}
</script>

<template>
  <PageContainer>
    <PageHeader :title="wallet?.name ?? $t('balance.detailing')">
      <template v-if="wallet" #badge>
        <Badge variant="outline">{{ $t(typeKey('wallet', wallet.type)) }}</Badge>
        <StatusBadge v-if="!wallet.active" :active="false" feminine />
      </template>
      <template v-if="wallet" #description>
        <template v-if="wallet.bank">{{ wallet.bank }}</template>
        <template v-else>{{ $t('balance.cash') }}</template>
        <template v-if="wallet.bank && accountLine(wallet)">
          {{ ' · ' }}<span class="font-mono tabular-nums">{{ accountLine(wallet) }}</span>
        </template>
      </template>
      <template v-if="wallet" #actions>
        <Button as-child variant="outline">
          <RouterLink :to="{ name: 'statement', query: { wallet: wallet.id } }">
            <ScrollText />{{ $t('balance.actions.view-statement') }}
          </RouterLink>
        </Button>
        <Button v-if="wallet.active" as-child variant="outline">
          <RouterLink :to="{ name: 'transfers.create', query: { from: wallet.id } }">
            <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
          </RouterLink>
        </Button>
        <Button v-else type="button" variant="outline" disabled>
          <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
        </Button>
        <Button type="button" :disabled="!wallet.active" @click="reconciliation.open(wallet)">
          <CheckCheck />{{ $t('balance.actions.reconcile') }}
        </Button>
      </template>
    </PageHeader>
    <ServerErrorAlert
      :messages="[
        ...reloadErrors.messages.value,
        ...pageHistoryMessages,
        ...actions.lateMessages.value,
        ...reconciliation.lateMessages.value,
      ]"
    />
    <template v-if="wallet">
      <Alert v-if="uncovered.length > 0" variant="attention" data-slot="shortfall-alert">
        <TriangleAlert />
        <AlertTitle>
          {{
            uncovered.length === 1
              ? $t('balance.warnings.uncovered', {
                  date: formatDayMonth(uncovered[0]!.invoice.dueDate),
                })
              : $t('balance.warnings.uncovered-many', { count: uncovered.length })
          }}
        </AlertTitle>
        <AlertDescription class="text-muted-foreground">
          <p v-for="{ invoice, shortfall } in uncovered" :key="invoice.id">
            {{
              $t(`balance.warnings.alert-detail${uncovered.length > 1 ? '-dated' : ''}`, {
                card: invoice.card.name,
                due: formatFullDate(invoice.dueDate),
                value: bareAmount(invoice.value, n),
                missing: bareAmount(shortfall, n),
              })
            }}
          </p>
          <div class="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :disabled="!canWithdraw"
              @click="actions.openMovement('WITHDRAWAL')"
            >
              <ArrowUpFromLine />{{ $t('balance.actions.withdraw') }}
            </Button>
            <Button as-child variant="outline" size="sm">
              <RouterLink :to="{ name: 'transfers.create', query: { from: wallet.id } }">
                <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
              </RouterLink>
            </Button>
          </div>
        </AlertDescription>
      </Alert>
      <Card class="gap-0 py-0">
        <DetailSection :title="$t('balance.detail.balance')" columns="md:grid-cols-1">
          <div v-if="hasCompartments" class="grid gap-3.5" data-slot="balance-split">
            <div class="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
              <DetailField :label="$t('balance.detail.free')">
                <CurrencyDisplay
                  :value="wallet.currentBalance"
                  :signed="wallet.currentBalance < 0"
                  glued
                  class="text-xl font-semibold"
                />
              </DetailField>
              <DetailField :label="$t('balance.detail.in-compartments')">
                <CurrencyDisplay
                  :value="wallet.compartmentsBalance"
                  class="text-xl font-semibold"
                />
              </DetailField>
              <DetailField :label="$t('balance.detail.total')" class="col-span-2 md:col-span-1">
                <CurrencyDisplay
                  :value="wallet.totalBalance"
                  :signed="wallet.totalBalance < 0"
                  glued
                  class="text-xl font-semibold"
                />
              </DetailField>
            </div>
            <div
              class="bg-muted flex h-2 overflow-hidden rounded-sm"
              role="img"
              :aria-label="
                $t('balance.detail.split', {
                  free: Math.round(freeShare),
                  compartments: 100 - Math.round(freeShare),
                })
              "
            >
              <span class="bg-primary" :style="{ width: `${freeShare}%` }" />
              <span
                class="bg-primary/35"
                :style="{ width: `${100 - freeShare}%` }"
                data-slot="split-compartments"
              />
            </div>
            <div class="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              <span>
                <i class="bg-primary mr-1.5 inline-block size-2 rounded-xs align-middle" />
                {{ $t('balance.detail.free') }}
              </span>
              <span>
                <i class="bg-primary/35 mr-1.5 inline-block size-2 rounded-xs align-middle" />
                {{ $t('compartment.title') }}
              </span>
            </div>
          </div>
          <DetailField v-else :label="$t('balance.detail.current')">
            <CurrencyDisplay
              :value="wallet.currentBalance"
              :signed="wallet.currentBalance < 0"
              glued
              class="text-xl font-semibold"
            />
          </DetailField>
        </DetailSection>
        <DetailSection :title="$t('balance.detail.movement')">
          <DetailField :label="$t('balance.detail.last-entry')" mono>
            <DateTimeDisplay v-if="wallet.lastEntryOn" with-time :value="wallet.lastEntryOn" />
            <template v-else>---</template>
          </DetailField>
          <DetailField :label="$t('balance.detail.last-reconciliation')">
            <template v-if="lastReconciliation">
              <DateTimeDisplay
                with-time
                class="font-mono tabular-nums"
                :value="lastReconciliation.createdOn"
              />
              <span class="text-muted-foreground mt-0.5 block text-xs">
                {{ $t(lastReconciliation.text, { amount: lastReconciliation.amount }) }}
              </span>
            </template>
            <span v-else class="text-muted-foreground">{{ $t('wallet.reconciliation.none') }}</span>
          </DetailField>
        </DetailSection>
      </Card>
      <CompartmentsCard
        :compartments="compartments"
        :wallet-active="wallet.active"
        @deposit="actions.openMovement('DEPOSIT', $event)"
        @withdraw="actions.openMovement('WITHDRAWAL', $event)"
        @create="actions.openCreate()"
        @history="openHistory"
        @edit="actions.openEdit"
        @remove="actions.openRemove"
      />
      <ReconciliationHistory
        :wallet-id="wallet.id"
        :reconciliations="history.reconciliations.value"
        :total="history.total.value"
        :current-page="history.current.value"
        :page-size="history.size.value"
        :selected-id="history.selectedId.value"
        :loading="history.loading.value"
        :failed="history.failed.value"
        :can-reconcile="wallet.active"
        @page-changed="history.change"
        @retry="history.retry()"
        @reconcile="reconciliation.open(wallet)"
      />
    </template>
  </PageContainer>
  <ReconcileDialog
    :wallet="reconciliation.target.value"
    :loading="reconciliation.loading.value"
    :messages="reconciliation.messages.value"
    :balance-change="reconciliation.balanceChange.value"
    @close="reconciliation.close()"
    @reconcile="reconciliation.reconcile"
  />
  <CompartmentFormDialog
    :open="actions.formOpen.value"
    :compartment="actions.formTarget.value"
    :wallet-name="wallet?.name ?? ''"
    :loading="compartmentsStore.loading"
    :messages="actions.formErrors.generalMessages.value"
    :field-errors="actions.formErrors.fieldMessages.value"
    @close="actions.closeForm()"
    @submit="actions.submitForm"
  />
  <DeleteCompartmentDialog
    :compartment="actions.removeTarget.value"
    :wallet-name="wallet?.name ?? ''"
    :loading="compartmentsStore.loading"
    :messages="actions.removeErrors.messages.value"
    @close="actions.closeRemove()"
    @confirm="actions.confirmRemove()"
    @withdraw-all="actions.withdrawAll()"
  />
  <CompartmentMovementDialog
    :request="actions.movementRequest.value"
    :wallet-name="wallet?.name ?? ''"
    :free-balance="wallet?.currentBalance ?? 0"
    :compartments="compartments"
    :loading="compartmentsStore.loading"
    :messages="actions.movementErrors.generalMessages.value"
    :field-errors="actions.movementErrors.fieldMessages.value"
    @close="actions.closeMovement()"
    @move="actions.move"
  />
</template>
