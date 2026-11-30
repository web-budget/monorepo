<script setup lang="ts">
import { Check, CircleAlert, CreditCard, Wallet } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import InputField from '@/components/forms/InputField.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useOpenInvoice } from '@/composables/useOpenInvoice'
import { useServerErrors } from '@/composables/useServerErrors'
import { createPaymentSchema, PAYMENT_METHODS, toPaymentForm } from '@/schemas/movementSchema'
import type { CardListView, MovementType, PaymentForm, WalletListView } from '@/types'
import { cardLabel } from '@/utils/invoices'
import { formatLocalDate } from '@/utils/localDate'
import { fromCents, toCents } from '@/utils/money'
import { walletLabel } from '@/utils/walletLabel'

interface PayableMovement {
  id: string
  name: string
  type: MovementType
  value: number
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

const movementValue = computed(() => props.movement?.value ?? 0)

function initialValues() {
  const suggestedCard = props.movement?.suggestedCard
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
    () => props.movement?.type === 'INCOME',
  ),
  initialValues: initialValues(),
})

const balance = ref<number | null>(null)

const onCard = computed(() => form.values.via === 'CARD')
const cardAllowed = computed(
  () => props.movement?.type === 'EXPENSE' && !props.movement.invoicePayment,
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
  const month = (props.movement?.financialPeriod?.name ?? '').split(' de ')[0]
  return `${selectedCard.value?.name ?? ''}, ${month}`
})
const cardOptions = computed(() =>
  props.cards.map((card) => ({ value: card.id, label: cardLabel(card) })),
)
const receiving = computed(() => props.movement?.type === 'INCOME')
const walletOptions = computed(() =>
  props.wallets.map((wallet) => ({ value: wallet.id, label: walletLabel(wallet) })),
)
const discount = computed(() => Number(form.values.discount))
const amount = computed(() => Math.max(0, movementValue.value - discount.value))
const balanceAfter = computed(() =>
  balance.value === null ? null : balance.value + (receiving.value ? amount.value : -amount.value),
)

watch(
  () => props.movement,
  () =>
    form.resetForm({
      values: initialValues(),
    }),
)

const programmaticCents: Record<'amountToPay' | 'discount', number | null> = {
  amountToPay: null,
  discount: null,
}

function syncField(name: 'amountToPay' | 'discount', cents: number) {
  if (toCents(Number(form.values[name])) !== cents) {
    programmaticCents[name] = cents
    form.setFieldValue(name, fromCents(cents), form.errors.value[name] !== undefined)
  }
}

function editedByUser(name: 'amountToPay' | 'discount', value: unknown) {
  const programmatic = programmaticCents[name] === toCents(Number(value))
  programmaticCents[name] = null
  return !programmatic
}

watch(
  () => form.values.amountToPay,
  (amountToPay) => {
    if (editedByUser('amountToPay', amountToPay)) {
      const amountCents = toCents(
        typeof amountToPay === 'number' ? amountToPay : movementValue.value,
      )
      syncField('discount', Math.max(0, toCents(movementValue.value) - amountCents))
    }
  },
)

watch(
  () => form.values.discount,
  (discountValue) => {
    if (editedByUser('discount', discountValue)) {
      syncField(
        'amountToPay',
        Math.max(0, toCents(movementValue.value) - toCents(Number(discountValue))),
      )
    }
  },
)

watch(
  () => form.values.wallet,
  async (walletId) => {
    balance.value = null
    if (walletId) {
      await balanceErrors.run(async () => {
        balance.value = await props.balanceOf(walletId)
      })
    }
  },
)

watch(
  () => [onCard.value, form.values.card, props.movement?.financialPeriod?.id] as const,
  ([cardSelected, card, financialPeriod]) =>
    openInvoice.check(cardSelected ? card : null, financialPeriod),
  { immediate: true },
)

const submit = form.handleSubmit((values) => {
  emit('pay', props.movement as PayableMovement, toPaymentForm(values as never))
})
</script>

<template>
  <Dialog :open="movement !== null" @update:open="emit('close')">
    <DialogContent class="sm:max-w-lg">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
        <DialogHeader>
          <DialogTitle>
            {{
              t(receiving ? 'movement.pay.title-receive' : 'movement.pay.title-pay', {
                name: movement?.name,
              })
            }}
          </DialogTitle>
          <DialogDescription class="sr-only">{{ movement?.name }}</DialogDescription>
        </DialogHeader>
        <ServerErrorAlert :messages="[...messages, ...balanceErrors.messages.value]" />
        <InputField name="paidOn" type="date" :label="t('movement.pay.paid-on')" required />
        <SegmentedField
          v-if="cardAllowed"
          name="via"
          :label="t('movement.pay.method.label')"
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
                period: movement?.financialPeriod?.name,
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
        <dl
          class="bg-muted/50 grid gap-1.5 rounded-md border p-3 text-sm"
          data-slot="payment-summary"
        >
          <div v-if="onCard" class="flex justify-between gap-3" data-slot="invoice-line">
            <dt class="text-muted-foreground">{{ t('movement.pay.invoice') }}</dt>
            <dd>{{ invoiceLabel }}</dd>
          </div>
          <div v-else-if="balance !== null" class="flex justify-between gap-3">
            <dt class="text-muted-foreground">{{ t('movement.pay.wallet-balance') }}</dt>
            <dd><CurrencyDisplay :value="balance" :signed="balance < 0" glued /></dd>
          </div>
          <div class="flex justify-between gap-3">
            <dt class="text-muted-foreground">{{ t('movement.pay.movement-value') }}</dt>
            <dd><CurrencyDisplay :value="movement?.value ?? 0" /></dd>
          </div>
          <div class="flex justify-between gap-3">
            <dt class="text-muted-foreground">{{ t('movement.pay.discount-value') }}</dt>
            <dd><CurrencyDisplay :value="discount" /></dd>
          </div>
          <div class="flex justify-between gap-3 border-t pt-1.5 font-semibold">
            <dt>
              {{ t(receiving ? 'movement.pay.amount-received' : 'movement.pay.amount-paid') }}
            </dt>
            <dd><CurrencyDisplay :value="amount" /></dd>
          </div>
          <div
            v-if="!onCard && balanceAfter !== null"
            class="flex justify-between gap-3 font-semibold"
          >
            <dt>{{ t('movement.pay.balance-after') }}</dt>
            <dd><CurrencyDisplay :value="balanceAfter" :signed="balanceAfter < 0" glued /></dd>
          </div>
        </dl>
        <DialogFooter>
          <Button type="button" variant="outline" @mousedown.prevent @click="emit('close')">
            {{ t('form.cancel') }}
          </Button>
          <Button type="submit" :disabled="loading || (onCard && openInvoice.missing.value)">
            <Check />{{ t('movement.pay.confirm') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
