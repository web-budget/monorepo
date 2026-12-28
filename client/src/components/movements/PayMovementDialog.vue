<script setup lang="ts">
import { Check, CircleAlert, CreditCard, Wallet } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'
import InputField from '@/components/forms/InputField.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useConditionalFields } from '@/composables/useConditionalFields'
import { useLastPresent } from '@/composables/useLastPresent'
import { useOpenInvoice } from '@/composables/useOpenInvoice'
import { usePaymentAmounts } from '@/composables/usePaymentAmounts'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { createPaymentSchema, PAYMENT_METHODS, toPaymentForm } from '@/schemas/movementSchema'
import { choicesOfCards, choicesOfWallets } from '@/utils/choices'
import type { CardListView, MovementType, PaymentForm, WalletListView } from '@/types'
import { formatLocalDate } from '@/utils/localDate'
import { movementValueForPayment } from '@/utils/paymentAmounts'
import { monthOf } from '@/utils/periods'

interface PayableMovement {
  id: string
  name: string
  type: MovementType
  value: number
  estimated?: boolean
  invoicePayment?: boolean
  suggestedCard?: string | null
  financialPeriod?: { id: string; name: string }
}

const props = defineProps<{
  movement: PayableMovement | null
  wallets: WalletListView[]
  cards: CardListView[]
  loading: boolean
  messages: string[]
  balanceOf: (walletId: string) => Promise<number>
}>()

const emit = defineEmits<{ close: []; pay: [movement: PayableMovement, form: PaymentForm] }>()

const { t } = useI18n()
const balanceErrors = useServerErrors()
const openInvoice = useOpenInvoice()

const shownMovement = useLastPresent(() => props.movement)
const movementValue = computed(() => shownMovement.value?.value ?? 0)
const estimated = computed(() => shownMovement.value?.estimated ?? false)

function initialValues() {
  const suggestedCard = shownMovement.value?.suggestedCard
  return {
    paidOn: formatLocalDate(new Date()),
    via: suggestedCard ? ('CARD' as const) : ('WALLET' as const),
    wallet: props.wallets[0]?.id ?? '',
    card: suggestedCard ?? props.cards[0]?.id ?? '',
    amountToPay: movementValue.value,
    discount: 0,
  }
}

const form = useForm({
  validationSchema: createPaymentSchema(
    () => movementValue.value,
    () => shownMovement.value?.type === 'INCOME',
    () => estimated.value,
  ),
  initialValues: initialValues(),
  keepValuesOnUnmount: true,
})

const balance = ref<number | null>(null)
const loadBalance = usePending().latestOnly()

const onCard = computed(() => form.values.via === 'CARD')
const cardAllowed = computed(
  () => shownMovement.value?.type === 'EXPENSE' && !shownMovement.value.invoicePayment,
)
const methodOptions = computed(() =>
  PAYMENT_METHODS.map((method) => ({
    value: method,
    label: t(`movement.pay.method.${method}`),
    icon: method === 'CARD' ? CreditCard : Wallet,
  })),
)
const selectedCard = computed(() => props.cards.find((card) => card.id === form.values.card))
const invoiceLabel = computed(() => {
  const month = monthOf(shownMovement.value?.financialPeriod?.name)
  return `${selectedCard.value?.name ?? ''}, ${month}`
})
const cardOptions = computed(() => choicesOfCards(props.cards))
const receiving = computed(() => shownMovement.value?.type === 'INCOME')
const walletOptions = computed(() => choicesOfWallets(props.wallets))
const discount = computed(() => Number(form.values.discount))
const amount = computed(() =>
  estimated.value
    ? Number(form.values.amountToPay ?? 0)
    : Math.max(0, movementValue.value - discount.value),
)
const paidMovementValue = computed(() =>
  estimated.value ? movementValueForPayment(amount.value, discount.value) : movementValue.value,
)
const balanceAfter = computed(() =>
  balance.value === null ? null : balance.value + (receiving.value ? amount.value : -amount.value),
)

watch(
  () => props.movement,
  (movement) => {
    if (movement) {
      form.resetForm({ values: initialValues() })
      openInvoice.clear()
    }
  },
)

usePaymentAmounts(
  form,
  () => movementValue.value,
  () => !estimated.value,
)

useConditionalFields(form, [
  { fields: ['wallet'], visible: () => !onCard.value },
  { fields: ['card'], visible: () => onCard.value },
])

watch(
  () => [form.values.wallet, props.movement] as const,
  async ([walletId, movement]) => {
    if (!movement) return
    balance.value = null
    await balanceErrors.run(() =>
      loadBalance(
        async () => (walletId ? await props.balanceOf(walletId) : null),
        (found) => {
          balance.value = found
        },
      ),
    )
  },
)

watch(
  () => [onCard.value, form.values.card, props.movement] as const,
  ([cardSelected, card, movement]) => {
    if (movement) {
      openInvoice.check(cardSelected ? card : null, movement.financialPeriod?.id)
    }
  },
  { immediate: true },
)

const submit = form.handleSubmit((values) => {
  if (!props.movement) return
  emit(
    'pay',
    props.movement,
    toPaymentForm(values as never, estimated.value ? paidMovementValue.value : undefined),
  )
})
</script>

<template>
  <ActionDialog
    :open="movement !== null"
    :title="
      t(receiving ? 'movement.pay.title-receive' : 'movement.pay.title-pay', {
        name: shownMovement?.name,
      })
    "
    :description="shownMovement?.name"
    description-hidden
    width="lg"
    :messages="[...messages, ...balanceErrors.messages.value]"
    :confirm-label="t('movement.pay.confirm')"
    :confirm-icon="Check"
    :confirm-disabled="onCard && openInvoice.missing.value"
    :loading="loading"
    form
    @close="emit('close')"
    @confirm="submit"
  >
    <InputField name="paidOn" type="date" :label="t('movement.pay.paid-on')" required />
    <SegmentedField
      v-if="cardAllowed"
      name="via"
      :label="t('movement.pay.method.label')"
      class="[&>div]:w-full [&>div>button]:min-w-min [&>div>button]:flex-1 [&>div>button]:whitespace-nowrap"
      :options="methodOptions"
      required
    />
    <SelectField
      v-if="onCard"
      name="card"
      :label="t('movement.pay.card')"
      :options="cardOptions"
      required
    />
    <Alert
      v-if="onCard && openInvoice.missing.value"
      variant="destructive"
      data-slot="no-open-invoice"
    >
      <CircleAlert />
      <AlertTitle>
        {{
          t('movement.form.no-open-invoice', {
            card: selectedCard?.name,
            period: shownMovement?.financialPeriod?.name,
          })
        }}
      </AlertTitle>
      <AlertDescription>{{ t('movement.form.no-open-invoice-hint') }}</AlertDescription>
    </Alert>
    <SelectField
      v-if="!onCard"
      name="wallet"
      :label="t('movement.pay.wallet')"
      :options="walletOptions"
      required
    />
    <MoneyField
      name="amountToPay"
      :label="t(receiving ? 'movement.pay.amount-to-receive' : 'movement.pay.amount-to-pay')"
      required
    />
    <MoneyField name="discount" :label="t('movement.pay.discount')" />
    <StatementSummary data-slot="payment-summary">
      <StatementRow v-if="onCard" :label="t('movement.pay.invoice')" data-slot="invoice-line">
        {{ invoiceLabel }}
      </StatementRow>
      <StatementRow v-else-if="balance !== null" :label="t('movement.pay.wallet-balance')">
        <CurrencyDisplay :value="balance" :signed="balance < 0" glued />
      </StatementRow>
      <StatementRow
        v-if="estimated"
        :label="t('movement.pay.expected-value')"
        data-slot="expected-value"
      >
        <CurrencyDisplay :value="movementValue" />
      </StatementRow>
      <StatementRow :label="t('movement.pay.movement-value')" data-slot="movement-value">
        <CurrencyDisplay :value="paidMovementValue" />
      </StatementRow>
      <StatementRow :label="t('movement.pay.discount-value')">
        <CurrencyDisplay :value="discount" />
      </StatementRow>
      <StatementRow
        :label="t(receiving ? 'movement.pay.amount-received' : 'movement.pay.amount-paid')"
        variant="total"
      >
        <CurrencyDisplay :value="amount" />
      </StatementRow>
      <StatementRow
        v-if="!onCard && balanceAfter !== null"
        :label="t('movement.pay.balance-after')"
        variant="emphasis"
      >
        <CurrencyDisplay :value="balanceAfter" :signed="balanceAfter < 0" glued />
      </StatementRow>
    </StatementSummary>
  </ActionDialog>
</template>
