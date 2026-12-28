<script setup lang="ts">
import { Check, CircleAlert, CreditCard, Wallet, X } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyInput from '@/components/forms/MoneyInput.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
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
import { useCompact } from '@/composables/useCompact'
import { useConditionalFields } from '@/composables/useConditionalFields'
import { useFitSteps } from '@/composables/useFitSteps'
import { useOpenInvoices } from '@/composables/useOpenInvoices'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { PAYMENT_METHODS } from '@/schemas/movementSchema'
import { batchPaymentSchema, toBatchCommonFields } from '@/schemas/batchPaymentSchema'
import { choicesOfCards } from '@/utils/choices'
import type { BatchPaymentForm, CardListView, WalletBalanceView } from '@/types'
import {
  batchTotals,
  distinctPeriods,
  firstIssue,
  lineIssue,
  refusalKey,
  startLine,
  toBatchPaymentForm,
  withAmount,
  withDiscount,
} from '@/utils/batchPayment'
import type { BatchLine, BatchLineIssue, BatchMovement } from '@/utils/batchPayment'
import { formatLocalDate, parseLocalDate } from '@/utils/localDate'
import { formatBalance } from '@/utils/money'
import { monthOf } from '@/utils/periods'
import { walletLabel } from '@/utils/walletLabel'
import { joinWords } from '@/utils/words'

interface BatchSummary {
  receiving: boolean
  total: number
  walletName?: string
  cardName?: string
}

const props = defineProps<{
  open: boolean
  movements: BatchMovement[]
  wallets: WalletBalanceView[]
  cards: CardListView[]
  loading: boolean
  messages: string[]
  refusals: Record<string, string>
  balanceOf: (walletId: string) => Promise<number>
}>()

const emit = defineEmits<{
  close: []
  remove: [id: string]
  pay: [form: BatchPaymentForm, summary: BatchSummary]
}>()

const { t, d, n } = useI18n()
const compact = useCompact()
const balanceErrors = useServerErrors()
const openInvoices = useOpenInvoices()

const lines = ref<BatchLine[]>([])
const balance = ref<number | null>(null)
const loadBalance = usePending().latestOnly()
// The dialog drops its transition: duration-200 would animate max-height and skew the measure.
useFitSteps(useTemplateRef<HTMLFormElement>('batchForm'), [
  'data-tight',
  'data-compact',
  'data-short',
])

function initialValues() {
  return {
    paidOn: formatLocalDate(new Date()),
    via: 'WALLET' as const,
    wallet: props.wallets[0]?.id ?? '',
    card: props.cards[0]?.id ?? '',
  }
}

const form = useForm({
  validationSchema: batchPaymentSchema,
  initialValues: initialValues(),
  keepValuesOnUnmount: true,
})

const receiving = computed(
  () => lines.value.length > 0 && lines.value.every((line) => line.movement.type === 'INCOME'),
)
const onCard = computed(() => !receiving.value && form.values.via === 'CARD')
const methodOptions = computed(() =>
  PAYMENT_METHODS.map((method) => ({
    value: method,
    label: t(`movement.pay.method.${method}`),
    icon: method === 'CARD' ? CreditCard : Wallet,
  })),
)
const walletOptions = computed(() =>
  props.wallets.map((wallet) => ({
    value: wallet.id,
    label: t('movement.form.wallet-option', {
      name: walletLabel(wallet),
      balance: formatBalance(n, wallet.currentBalance),
    }),
  })),
)
const cardOptions = computed(() => choicesOfCards(props.cards))
const selectedCard = computed(() => props.cards.find((card) => card.id === form.values.card))
const selectedWallet = computed(() =>
  props.wallets.find((wallet) => wallet.id === form.values.wallet),
)
const periods = computed(() => distinctPeriods(lines.value))
const periodIds = computed(() => periods.value.map((period) => period.id))
const invoiceMonths = computed(() =>
  joinWords(
    periods.value.map(({ name }) => monthOf(name)),
    t('movement.batch.and'),
  ),
)
const missingMonths = computed(() =>
  joinWords(
    periods.value
      .filter((period) => openInvoices.missing.value.includes(period.id))
      .map(({ name }) => monthOf(name)),
    t('movement.batch.and'),
  ),
)
const invoiceMissing = computed(() => onCard.value && openInvoices.missing.value.length > 0)
const totals = computed(() => batchTotals(lines.value))
const anyEstimated = computed(() => lines.value.some((line) => line.movement.estimated))
const balanceAfter = computed(() =>
  balance.value === null
    ? null
    : balance.value + (receiving.value ? totals.value.paid : -totals.value.paid),
)
const blocked = computed(
  () =>
    props.loading ||
    lines.value.length === 0 ||
    firstIssue(lines.value) !== null ||
    invoiceMissing.value,
)

const ISSUE_KEYS: Record<BatchLineIssue, string> = {
  required: 'validation.required',
  'above-value': 'movement.batch.above-value',
  'discount-too-high': 'validation.discount-too-high',
}

function issueText(line: BatchLine): string | null {
  const issue = lineIssue(line)
  return issue === null ? null : t(ISSUE_KEYS[issue])
}

function refusalText(line: BatchLine): string | null {
  const code = props.refusals[line.movement.id]
  return code === undefined ? null : t(refusalKey(code))
}

function dueText(line: BatchLine): string {
  return t('movement.batch.due', { date: d(parseLocalDate(line.movement.dueDate), 'short') })
}

function update(index: number, change: (line: BatchLine) => BatchLine) {
  lines.value = lines.value.map((line, position) => (position === index ? change(line) : line))
}

function remove(id: string) {
  lines.value = lines.value.filter((line) => line.movement.id !== id)
  emit('remove', id)
  if (lines.value.length === 0) {
    emit('close')
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      lines.value = props.movements.map(startLine)
      form.resetForm({ values: initialValues() })
    }
  },
  { immediate: true },
)

watch(
  () => [form.values.wallet, props.open] as const,
  async ([walletId, open]) => {
    balance.value = null
    await balanceErrors.run(() =>
      loadBalance(
        async () => (open && walletId ? await props.balanceOf(walletId) : null),
        (found) => {
          balance.value = found
        },
      ),
    )
  },
  { immediate: true },
)

watch(
  () => [onCard.value, form.values.card, periodIds.value.join(',')] as const,
  ([cardSelected, card]) => openInvoices.check(cardSelected ? card : null, periodIds.value),
  { immediate: true },
)

useConditionalFields(form, [
  { fields: ['wallet'], visible: () => !onCard.value },
  { fields: ['card'], visible: () => onCard.value },
])

const submit = form.handleSubmit((values) => {
  if (blocked.value) {
    return
  }
  emit('pay', toBatchPaymentForm(toBatchCommonFields(values as never), lines.value), {
    receiving: receiving.value,
    total: totals.value.paid,
    walletName: onCard.value ? undefined : selectedWallet.value?.name,
    cardName: onCard.value ? selectedCard.value?.name : undefined,
  })
})
</script>

<template>
  <Dialog :open="open" @update:open="emit('close')">
    <DialogContent
      class="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-y-auto transition-none sm:max-w-[720px]"
    >
      <form
        ref="batchForm"
        class="group/fit flex min-h-0 flex-col gap-4 *:shrink-0 data-tight:gap-2"
        novalidate
        @submit.prevent="submit"
      >
        <DialogHeader>
          <DialogTitle>
            {{
              t(
                receiving ? 'movement.batch.title-receive' : 'movement.batch.title-pay',
                { count: lines.length },
                lines.length,
              )
            }}
          </DialogTitle>
          <DialogDescription class="sr-only">
            {{
              t(
                receiving ? 'movement.batch.title-receive' : 'movement.batch.title-pay',
                { count: lines.length },
                lines.length,
              )
            }}
          </DialogDescription>
        </DialogHeader>
        <Alert
          v-if="Object.keys(refusals).length > 0"
          variant="destructive"
          data-slot="batch-refused"
        >
          <CircleAlert />
          <AlertTitle>{{ t('movement.batch.refused-title') }}</AlertTitle>
          <AlertDescription>
            {{
              t(
                'movement.batch.refused-description',
                { count: Object.keys(refusals).length },
                Object.keys(refusals).length,
              )
            }}
          </AlertDescription>
        </Alert>
        <ServerErrorAlert :messages="[...messages, ...balanceErrors.messages.value]" />
        <div
          class="grid gap-4 group-data-tight/fit:gap-2 sm:grid-cols-[200px_1fr]"
          data-slot="common-fields"
        >
          <InputField name="paidOn" type="date" :label="t('movement.pay.paid-on')" required />
          <SegmentedField
            v-if="!receiving"
            name="via"
            :label="t('movement.pay.method.label')"
            :options="methodOptions"
            required
          />
          <SelectField
            v-if="onCard"
            class="sm:col-span-2"
            name="card"
            :label="t('movement.pay.card')"
            :options="cardOptions"
            required
          />
          <SelectField
            v-else
            class="sm:col-span-2"
            name="wallet"
            :label="t('movement.pay.wallet')"
            :options="walletOptions"
            required
          />
        </div>
        <Alert v-if="invoiceMissing" variant="destructive" data-slot="no-open-invoice">
          <CircleAlert />
          <AlertTitle>
            {{
              t('movement.form.no-open-invoice', {
                card: selectedCard?.name,
                period: missingMonths,
              })
            }}
          </AlertTitle>
          <AlertDescription>{{ t('movement.form.no-open-invoice-hint') }}</AlertDescription>
        </Alert>
        <div
          v-if="!compact"
          class="max-h-[296px] min-h-40 shrink! overflow-y-auto rounded-md border group-data-short/fit:min-h-22"
          data-slot="batch-lines"
        >
          <table class="w-full text-sm">
            <thead
              class="text-muted-foreground [&_th]:bg-muted text-xs [&_th]:sticky [&_th]:top-0 [&_th]:z-10"
            >
              <tr class="border-b">
                <th class="px-3 py-2 text-left font-medium">{{ t('movement.batch.movement') }}</th>
                <th class="px-3 py-2 text-right font-medium">{{ t('movement.batch.expected') }}</th>
                <th class="px-3 py-2 text-right font-medium">{{ t('movement.batch.discount') }}</th>
                <th class="px-3 py-2 text-right font-medium">
                  {{
                    t(receiving ? 'movement.batch.amount-received' : 'movement.batch.amount-paid')
                  }}
                </th>
                <th class="w-10 px-2 py-2"></th>
              </tr>
            </thead>
            <tbody>
              <template v-for="(line, index) in lines" :key="line.movement.id">
                <tr
                  :class="[
                    refusalText(line) === null ? 'border-b' : 'bg-destructive/10 border-b-0',
                    refusalText(line) !== null && 'shadow-[inset_3px_0_0_var(--destructive)]',
                  ]"
                  data-slot="batch-line"
                >
                  <td class="px-3 py-2">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                      {{ line.movement.name }}
                      <EstimatedBadge v-if="line.movement.estimated" />
                    </div>
                    <div class="text-muted-foreground font-mono text-xs">{{ dueText(line) }}</div>
                  </td>
                  <td class="px-3 py-2 text-right">
                    <CurrencyDisplay :value="line.movement.value" />
                  </td>
                  <td class="px-3 py-2 align-top">
                    <MoneyInput
                      :model-value="line.discount"
                      :label="`${t('movement.batch.discount')}: ${line.movement.name}`"
                      @update:model-value="
                        (value) => update(index, (current) => withDiscount(current, value))
                      "
                    />
                  </td>
                  <td class="px-3 py-2 align-top">
                    <MoneyInput
                      :model-value="line.amountToPay"
                      :label="`${t(receiving ? 'movement.batch.amount-received' : 'movement.batch.amount-paid')}: ${line.movement.name}`"
                      @update:model-value="
                        (value) => update(index, (current) => withAmount(current, value))
                      "
                    />
                    <p
                      v-if="issueText(line)"
                      class="text-destructive mt-1 text-right text-xs"
                      data-slot="line-issue"
                    >
                      {{ issueText(line) }}
                    </p>
                  </td>
                  <td class="px-2 py-2 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      class="size-7"
                      :aria-label="t('movement.batch.remove-line', { name: line.movement.name })"
                      @click="remove(line.movement.id)"
                    >
                      <X />
                    </Button>
                  </td>
                </tr>
                <tr
                  v-if="refusalText(line)"
                  class="bg-destructive/10 border-b shadow-[inset_3px_0_0_var(--destructive)]"
                  data-slot="line-refusal"
                >
                  <td colspan="5" class="text-destructive px-3 pb-2 text-xs">
                    {{ refusalText(line) }}
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <div
          v-else
          class="grid max-h-[330px] min-h-40 shrink! content-start gap-2 overflow-y-auto group-data-short/fit:min-h-32"
          data-slot="batch-lines"
        >
          <div
            v-for="(line, index) in lines"
            :key="line.movement.id"
            :class="[
              'grid gap-2 rounded-md border p-3',
              refusalText(line) !== null &&
                'bg-destructive/10 shadow-[inset_3px_0_0_var(--destructive)]',
            ]"
            data-slot="batch-line"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  {{ line.movement.name }}
                  <EstimatedBadge v-if="line.movement.estimated" />
                </div>
                <div class="text-muted-foreground font-mono text-xs">{{ dueText(line) }}</div>
              </div>
              <div class="flex items-center gap-2">
                <CurrencyDisplay :value="line.movement.value" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  class="size-7"
                  :aria-label="t('movement.batch.remove-line', { name: line.movement.name })"
                  @click="remove(line.movement.id)"
                >
                  <X />
                </Button>
              </div>
            </div>
            <div class="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
              <div class="grid gap-1">
                <span class="text-muted-foreground text-xs">{{
                  t('movement.batch.discount')
                }}</span>
                <MoneyInput
                  class="w-full!"
                  :model-value="line.discount"
                  :label="`${t('movement.batch.discount')}: ${line.movement.name}`"
                  @update:model-value="
                    (value) => update(index, (current) => withDiscount(current, value))
                  "
                />
              </div>
              <div class="grid gap-1">
                <span class="text-muted-foreground text-xs">
                  {{
                    t(receiving ? 'movement.batch.amount-received' : 'movement.batch.amount-paid')
                  }}
                </span>
                <MoneyInput
                  class="w-full!"
                  :model-value="line.amountToPay"
                  :label="`${t(receiving ? 'movement.batch.amount-received' : 'movement.batch.amount-paid')}: ${line.movement.name}`"
                  @update:model-value="
                    (value) => update(index, (current) => withAmount(current, value))
                  "
                />
              </div>
            </div>
            <p v-if="issueText(line)" class="text-destructive text-xs" data-slot="line-issue">
              {{ issueText(line) }}
            </p>
            <p v-if="refusalText(line)" class="text-destructive text-xs" data-slot="line-refusal">
              {{ refusalText(line) }}
            </p>
          </div>
        </div>
        <dl
          class="bg-muted/50 grid gap-1.5 rounded-md border p-3 text-sm group-data-compact/fit:flex group-data-compact/fit:flex-wrap group-data-compact/fit:justify-between group-data-compact/fit:gap-x-4 group-data-compact/fit:gap-y-0.5 group-data-compact/fit:p-2 group-data-compact/fit:text-xs"
          data-slot="payment-summary"
        >
          <div v-if="onCard" class="flex justify-between gap-3" data-slot="invoice-line">
            <dt class="text-muted-foreground">{{ t('movement.pay.invoice') }}</dt>
            <dd>{{ selectedCard?.name }}, {{ invoiceMonths }}</dd>
          </div>
          <div
            v-else-if="balance !== null"
            class="flex justify-between gap-3 group-data-compact/fit:hidden"
          >
            <dt class="text-muted-foreground">{{ t('movement.pay.wallet-balance') }}</dt>
            <dd><CurrencyDisplay :value="balance" :signed="balance < 0" glued /></dd>
          </div>
          <div class="flex justify-between gap-3 group-data-compact/fit:hidden">
            <dt class="text-muted-foreground">{{ t('movement.batch.expected-total') }}</dt>
            <dd><CurrencyDisplay :value="totals.value" /></dd>
          </div>
          <div
            v-if="anyEstimated"
            class="flex justify-between gap-3 group-data-compact/fit:hidden"
            data-slot="movements-total"
          >
            <dt class="text-muted-foreground">{{ t('movement.batch.movements-total') }}</dt>
            <dd><CurrencyDisplay :value="totals.movements" /></dd>
          </div>
          <div class="flex justify-between gap-3 group-data-compact/fit:hidden">
            <dt class="text-muted-foreground">{{ t('movement.batch.discount-total') }}</dt>
            <dd><CurrencyDisplay :value="totals.discount" /></dd>
          </div>
          <div
            class="flex justify-between gap-3 border-t pt-1.5 font-semibold group-data-compact/fit:border-t-0 group-data-compact/fit:pt-0"
            data-slot="paid-total"
          >
            <dt>
              {{ t(receiving ? 'movement.batch.received-total' : 'movement.batch.paid-total') }}
            </dt>
            <dd><CurrencyDisplay :value="totals.paid" /></dd>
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
          <Button type="submit" :disabled="blocked">
            <Check />{{ t('movement.pay.confirm') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
