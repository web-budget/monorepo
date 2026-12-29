<script setup lang="ts">
import { ArrowLeftRight, Coins, Wallet } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SectionCard from '@/components/common/SectionCard.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import ListState from '@/components/listing/ListState.vue'
import { Button } from '@/components/ui/button'
import BalanceListSkeleton from '@/components/wallets/BalanceListSkeleton.vue'
import BalanceRulerRow from '@/components/wallets/BalanceRulerRow.vue'
import BalanceTotalCard from '@/components/wallets/BalanceTotalCard.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import WalletWarningsDialog from '@/components/wallets/WalletWarningsDialog.vue'
import { useCompartmentActions } from '@/composables/useCompartmentActions'
import { useReconciliation } from '@/composables/useReconciliation'
import { useServerErrors } from '@/composables/useServerErrors'
import { useAuthStore } from '@/stores/auth'
import { useCompartmentsStore } from '@/stores/compartments'
import type { CompartmentMovementDirection, WalletBalancesView, WalletBalanceView } from '@/types'
import { typeKey } from '@/utils/typeLabels'
import { groupBalances } from '@/utils/walletBalances'

const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const compartmentsStore = useCompartmentsStore()

const loadErrors = useServerErrors()
const actionErrors = useServerErrors()

const balances = ref<WalletBalancesView | null>(null)
const loading = ref(true)
const failed = ref(false)
const warningsTarget = ref<WalletBalanceView | null>(null)
const movementWallet = ref<WalletBalanceView | null>(null)

const groups = computed(() => groupBalances(balances.value?.wallets ?? []))
const listState = computed(() => {
  if (failed.value) {
    return 'error'
  }
  if (loading.value) {
    return 'loading'
  }
  return groups.value.length === 0 ? 'empty' : 'groups'
})
const canRegister = computed(() => auth.hasRole('REGISTRATION'))

async function load() {
  loading.value = true
  failed.value = !(await loadErrors.run(async () => {
    balances.value = await walletBalancesApi.balances()
  }))
  loading.value = false
}

onMounted(load)

const actions = useCompartmentActions({
  walletId: () => movementWallet.value!.id,
  walletName: () => movementWallet.value!.name,
  reload: load,
})

const reconciliation = useReconciliation(load)

const listCopy = computed(() => ({
  emptyTitle: t('balance.list.empty-title'),
  emptyDescription: t('balance.list.empty-description'),
  emptyAction: t('balance.list.empty-action'),
  errorDescription: t('balance.list.error-description'),
}))

function openDetail(wallet: WalletBalanceView) {
  return router.push({ name: 'balances.detail', params: { id: wallet.id } })
}

function openStatement(wallet: WalletBalanceView) {
  return router.push({ name: 'statement', query: { wallet: wallet.id } })
}

function openTransfer(wallet?: WalletBalanceView) {
  return router.push({ name: 'transfers.create', query: wallet ? { from: wallet.id } : {} })
}

async function openMovement(direction: CompartmentMovementDirection, wallet: WalletBalanceView) {
  movementWallet.value = wallet
  if (await actionErrors.run(() => compartmentsStore.findAll(wallet.id))) {
    actions.openMovement(direction)
  }
}

function withdrawFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return wallet ? openMovement('WITHDRAWAL', wallet) : undefined
}

function transferFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return openTransfer(wallet ?? undefined)
}

function viewFromWarnings() {
  const wallet = warningsTarget.value
  warningsTarget.value = null
  return wallet ? openDetail(wallet) : undefined
}
</script>

<template>
  <PageContainer class="gap-6">
    <PageHeader :title="$t('balance.title')" :description="$t('balance.description')">
      <template #actions>
        <Button type="button" variant="outline" @click="openTransfer()">
          <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
        </Button>
      </template>
    </PageHeader>
    <ServerErrorAlert
      :messages="[
        ...actionErrors.messages.value,
        ...actions.lateMessages.value,
        ...reconciliation.lateMessages.value,
      ]"
    />
    <ListState
      v-if="listState === 'error' || listState === 'empty'"
      :kind="listState"
      entity="balance"
      :icon="Coins"
      :action-icon="Wallet"
      outline-action
      :creatable="canRegister"
      :copy="listCopy"
      @create="router.push({ name: 'wallets' })"
      @retry="load()"
    />
    <template v-else>
      <BalanceTotalCard :balances="listState === 'groups' ? balances : null" :groups="groups" />
      <BalanceListSkeleton v-if="listState === 'loading'" />
      <template v-else>
        <SectionCard
          v-for="group in groups"
          :key="group.type"
          :title="$t(typeKey('balance', group.type))"
          :data-group="group.type"
        >
          <template #title>
            {{ $t(typeKey('balance', group.type)) }}
            <span class="text-muted-foreground ml-2 font-mono text-xs font-normal">
              {{ group.wallets.length }}
            </span>
          </template>
          <template #actions>
            <CurrencyDisplay
              :value="group.subtotal"
              :signed="group.subtotal < 0"
              glued
              class="text-base font-semibold"
              data-slot="balance-subtotal"
            />
          </template>
          <BalanceRulerRow
            v-for="wallet in group.wallets"
            :key="wallet.id"
            :wallet="wallet"
            :largest="group.largest"
            @open="openDetail(wallet)"
            @warnings="warningsTarget = wallet"
            @deposit="openMovement('DEPOSIT', wallet)"
            @withdraw="openMovement('WITHDRAWAL', wallet)"
            @reconcile="reconciliation.open(wallet)"
            @statement="openStatement(wallet)"
            @transfer="openTransfer(wallet)"
          />
        </SectionCard>
      </template>
    </template>
    <WalletWarningsDialog
      :wallet="warningsTarget"
      @close="warningsTarget = null"
      @withdraw="withdrawFromWarnings()"
      @transfer="transferFromWarnings()"
      @view="viewFromWarnings()"
    />
    <CompartmentMovementDialog
      :request="actions.movementRequest.value"
      :wallet-name="movementWallet?.name ?? ''"
      :free-balance="movementWallet?.currentBalance ?? 0"
      :compartments="compartmentsStore.compartments"
      :loading="compartmentsStore.loading"
      :messages="actions.movementErrors.generalMessages.value"
      :field-errors="actions.movementErrors.fieldMessages.value"
      @close="actions.closeMovement()"
      @move="actions.move"
    />
    <ReconcileDialog
      :wallet="reconciliation.target.value"
      :loading="reconciliation.loading.value"
      :messages="reconciliation.messages.value"
      :balance-change="reconciliation.balanceChange.value"
      @close="reconciliation.close()"
      @reconcile="reconciliation.reconcile"
    />
  </PageContainer>
</template>
