<script setup lang="ts">
import { CheckCheck, CircleAlert, CircleCheck } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import type { ReconcilableWallet } from '@/composables/useReconciliation'
import {
  RECONCILIATION_REASON_MAXIMUM,
  createReconciliationFormSchema,
  reconciliationDifference,
  toReconciliationForm,
  type ReconciliationFormValues,
} from '@/schemas/reconciliationSchema'
import type { ReconciliationForm } from '@/types'
import { signedAmount, type BalanceChange } from '@/utils/reconciliation'

const props = defineProps<{
  wallet: ReconcilableWallet | null
  loading: boolean
  messages: string[]
  balanceChange: BalanceChange | null
}>()

const emit = defineEmits<{
  close: []
  reconcile: [wallet: ReconcilableWallet, form: ReconciliationForm]
}>()

const { n } = useI18n()

const walletBalance = computed(() => props.wallet?.balance ?? 0)
const hasCompartments = computed(() => (props.wallet?.compartments.length ?? 0) > 0)

const form = useForm({
  validationSchema: createReconciliationFormSchema(() => walletBalance.value),
})

const informedBalance = computed(() => {
  const value: unknown = form.values.informedBalance
  return typeof value === 'number' && Number.isFinite(value) ? value : null
})
const difference = computed(() =>
  informedBalance.value === null
    ? null
    : reconciliationDifference(informedBalance.value, walletBalance.value),
)
const hasDifference = computed(() => difference.value !== null && difference.value !== 0)
const matches = computed(() => difference.value === 0)

watch(
  () => props.wallet?.id,
  () => form.resetForm({ values: {} }),
)

const submit = form.handleSubmit((values) => {
  if (!hasDifference.value) {
    return
  }
  emit(
    'reconcile',
    props.wallet as ReconcilableWallet,
    toReconciliationForm(values as unknown as ReconciliationFormValues, walletBalance.value),
  )
})
</script>

<template>
  <ActionDialog
    :open="wallet !== null"
    :title="$t('wallet.reconcile.title', { name: wallet?.name })"
    :description="wallet?.name"
    description-hidden
    width="lg"
    :messages="messages"
    :confirm-label="$t('wallet.reconcile.confirm')"
    :confirm-icon="CheckCheck"
    :confirm-disabled="matches"
    :loading="loading"
    form
    @close="emit('close')"
    @confirm="submit"
  >
    <Alert v-if="balanceChange" variant="destructive" data-slot="balance-changed">
      <CircleAlert />
      <AlertTitle>{{ $t('wallet.reconcile.balance-changed') }}</AlertTitle>
      <AlertDescription class="text-foreground">
        {{
          $t('wallet.reconcile.balance-changed-detail', {
            balance: signedAmount(balanceChange.balance, n),
            difference: signedAmount(balanceChange.difference, n),
          })
        }}
      </AlertDescription>
    </Alert>
    <div
      v-if="hasCompartments"
      class="grid gap-1.5 rounded-md border p-3 text-sm"
      data-slot="reconcile-reference"
    >
      <p class="text-muted-foreground text-xs font-medium">
        {{ $t('wallet.reconcile.in-wallet-now') }}
      </p>
      <dl class="grid gap-1">
        <div class="flex justify-between gap-3">
          <dt class="text-muted-foreground">{{ $t('wallet.reconcile.free-balance') }}</dt>
          <dd>
            <CurrencyDisplay
              :value="wallet!.freeBalance"
              :signed="wallet!.freeBalance < 0"
              bare
              glued
            />
          </dd>
        </div>
        <div
          v-for="compartment in wallet!.compartments"
          :key="compartment.id"
          class="flex justify-between gap-3"
        >
          <dt class="text-muted-foreground">{{ compartment.name }}</dt>
          <dd>
            <CurrencyDisplay
              :value="compartment.balance"
              :signed="compartment.balance < 0"
              bare
              glued
            />
          </dd>
        </div>
      </dl>
    </div>
    <MoneyField
      name="informedBalance"
      :label="
        wallet?.personal
          ? $t('wallet.reconcile.counted-balance')
          : $t('wallet.reconcile.bank-balance')
      "
      :placeholder="$t('wallet.reconcile.balance-example')"
      signed
      required
    />
    <StatementSummary data-slot="reconcile-summary">
      <StatementRow
        :label="
          hasCompartments
            ? $t('wallet.reconcile.total-balance')
            : $t('wallet.reconcile.wallet-balance')
        "
      >
        <CurrencyDisplay :value="walletBalance" :signed="walletBalance < 0" bare glued />
      </StatementRow>
      <StatementRow :label="$t('wallet.reconcile.informed-balance')">
        <CurrencyDisplay
          v-if="informedBalance !== null"
          :value="informedBalance"
          :signed="informedBalance < 0"
          bare
          glued
        />
        <span v-else class="text-muted-foreground font-mono">—</span>
      </StatementRow>
      <StatementRow :label="$t('wallet.reconcile.difference')" variant="total">
        <CurrencyDisplay
          v-if="difference !== null"
          :value="difference"
          :signed="difference < 0"
          :tone="difference > 0 ? 'income' : undefined"
          bare
          glued
        />
        <span v-else class="text-muted-foreground font-mono">—</span>
      </StatementRow>
    </StatementSummary>
    <Alert v-if="matches" data-slot="balance-matches">
      <CircleCheck />
      <AlertTitle>{{ $t('wallet.reconcile.balance-matches') }}</AlertTitle>
    </Alert>
    <FormField
      v-if="hasDifference"
      v-slot="{ value, errors, handleChange, handleBlur }"
      name="reason"
      :validate-on-model-update="false"
    >
      <FormItem>
        <div class="flex items-center justify-between gap-2">
          <FormLabel required>{{ $t('wallet.reconcile.reason') }}</FormLabel>
          <span class="text-muted-foreground font-mono text-xs" data-slot="reason-counter">
            {{ (value ?? '').length }}/{{ RECONCILIATION_REASON_MAXIMUM }}
          </span>
        </div>
        <FormControl>
          <Textarea
            name="reason"
            :model-value="value"
            rows="2"
            :maxlength="RECONCILIATION_REASON_MAXIMUM"
            :placeholder="$t('wallet.reconcile.reason-example')"
            @update:model-value="handleChange($event, errors.length > 0)"
            @blur="handleBlur"
          />
        </FormControl>
        <FormMessage />
      </FormItem>
    </FormField>
  </ActionDialog>
</template>
