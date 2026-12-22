<script setup lang="ts">
import { ArrowDownLeft, ArrowUpRight, CircleAlert, CreditCard, Wallet } from 'lucide-vue-next'
import { useForm, type GenericObject } from 'vee-validate'
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormCard from '@/components/forms/FormCard.vue'
import FormSection from '@/components/forms/FormSection.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import ComboboxField from '@/components/forms/ComboboxField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import StatusToggle from '@/components/forms/StatusToggle.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useActiveCards } from '@/composables/useActiveCards'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useConditionalFields } from '@/composables/useConditionalFields'
import { useCrudForm } from '@/composables/useCrudForm'
import { useMovementFilterOptions } from '@/composables/useMovementFilterOptions'
import { useOpenInvoice } from '@/composables/useOpenInvoice'
import { usePaymentAmounts } from '@/composables/usePaymentAmounts'
import {
  MOVEMENT_TYPES,
  movementFormDefaults,
  movementFormSchema,
  toMovementCreateForm,
  toMovementFormValues,
  toMovementUpdateForm,
} from '@/schemas/movementSchema'
import { useMovementsStore } from '@/stores/movements'
import { cardLabel } from '@/utils/invoices'
import { defaultPeriod } from '@/utils/movements'
import { formatBalance } from '@/utils/money'
import { walletLabel } from '@/utils/walletLabel'

const props = defineProps<{ id?: string }>()

const { t, n } = useI18n()

const store = useMovementsStore()
const options = useMovementFilterOptions()
const activeWallets = useActiveWallets()
const activeCards = useActiveCards()
const openInvoice = useOpenInvoice()

const form = useForm({
  validationSchema: movementFormSchema,
  initialValues: movementFormDefaults(),
  keepValuesOnUnmount: true,
})

const { messages, fields, submitting, loadingRecord, dirty, changeToList, onSubmit, run } =
  useCrudForm({
    routeName: 'movements',
    entity: 'movement',
    id: () => props.id,
    form,
    findOne: store.findOne,
    toFormValues: toMovementFormValues,
    create: (values) => store.create(toMovementCreateForm(values)),
    update: (id, values) => store.update(id, toMovementUpdateForm(values)),
    detailAfterUpdate: true,
    createDefaults,
    successDetail: (updating, values) => {
      if (updating) {
        return undefined
      }
      return values.paid ? 'movement.toast.created-paid-detail' : 'movement.toast.created-detail'
    },
  })

const updating = computed(() => props.id !== undefined)
const income = computed(() => form.values.type === 'INCOME')
const onCard = computed(() => !income.value && form.values.via === 'CARD')
const typeKey = computed(() => (income.value ? 'INCOME' : 'EXPENSE'))

const typeChoices = computed(() =>
  MOVEMENT_TYPES.map((type) => ({
    value: type,
    label: t(`movement.type.${type}`),
    icon: type === 'INCOME' ? ArrowDownLeft : ArrowUpRight,
  })),
)
const viaChoices = computed(() => [
  { value: 'WALLET', label: t('movement.pay.method.WALLET'), icon: Wallet },
  { value: 'CARD', label: t('movement.pay.method.CARD'), icon: CreditCard },
])
const periodChoices = computed(() =>
  options.periods.value
    .filter((period) => period.status === 'OPEN' || period.id === form.values.financialPeriod)
    .map((period) => {
      let suffix = ''
      if (period.expired) {
        suffix = ` · ${t('financial-period.status.expired-short')}`
      } else if (period.status === 'CLOSED') {
        suffix = ` · ${t('financial-period.status.closed-short')}`
      }
      return { value: period.id, label: `${period.name}${suffix}` }
    }),
)
const costCenterChoices = computed(() =>
  options.costCenters.value.map((costCenter) => ({
    value: costCenter.id,
    label: costCenter.fullName,
  })),
)
const classificationChoices = computed(() =>
  options.classifications.value
    .filter((classification) => classification.type === form.values.type)
    .map((classification) => ({ value: classification.id, label: classification.name })),
)
const walletChoices = computed(() =>
  activeWallets.wallets.value.map((wallet) => ({
    value: wallet.id,
    label: t('movement.form.wallet-option', {
      name: walletLabel(wallet),
      balance: formatBalance(n, wallet.currentBalance),
    }),
  })),
)
const cardChoices = computed(() =>
  activeCards.cards.value.map((card) => ({ value: card.id, label: cardLabel(card) })),
)
const invoiceMissing = computed(
  () => Boolean(form.values.paid) && onCard.value && openInvoice.missing.value,
)
const submitLabel = computed(() => {
  if (updating.value) {
    return t('form.save')
  }
  if (!form.values.paid) {
    return t('movement.form.submit-post')
  }
  return t(income.value ? 'movement.form.submit-post-received' : 'movement.form.submit-post-paid')
})
const selectedCard = computed(() =>
  activeCards.cards.value.find((card) => card.id === form.values.card),
)
const selectedPeriod = computed(() =>
  options.periods.value.find((period) => period.id === form.values.financialPeriod),
)

const { resetAmounts } = usePaymentAmounts(
  form,
  () => (typeof form.values.value === 'number' ? form.values.value : 0),
  () => Boolean(form.values.paid),
)

watch(
  () => [form.values.value, form.values.paid] as const,
  ([value, paid]) => {
    if (!paid) {
      return
    }
    if (typeof value === 'number') {
      resetAmounts()
    } else {
      form.setFieldValue('amountToPay', undefined)
    }
  },
)

watch(
  () => [onCard.value, form.values.card, form.values.financialPeriod] as const,
  ([cardSelected, card, financialPeriod]) =>
    openInvoice.check(cardSelected ? card : null, financialPeriod),
)

let optionsLoaded = false

function loadOptions() {
  return run(async () => {
    await Promise.all([options.load(), activeWallets.load(), activeCards.load()])
  })
}

function typedValues() {
  return Object.fromEntries(Object.entries(form.values).filter(([, value]) => value !== undefined))
}

function blankValues() {
  return Object.fromEntries(
    Object.keys(form.meta.value.initialValues as GenericObject).map((field) => [field, undefined]),
  )
}

function loadedDefaults() {
  const period = defaultPeriod(
    options.periods.value.filter((candidate) => candidate.status === 'OPEN'),
  )
  return {
    ...movementFormDefaults(),
    financialPeriod: period?.id,
    wallet: activeWallets.wallets.value[0]?.id,
    card: activeCards.cards.value[0]?.id,
  }
}

async function firstDefaults() {
  await loadOptions()
  optionsLoaded = true
  return { ...loadedDefaults(), ...typedValues() }
}

async function defaultsAfterCreating() {
  await run(() => activeWallets.load())
  return { ...blankValues(), ...loadedDefaults() }
}

function createDefaults() {
  return optionsLoaded ? defaultsAfterCreating() : firstDefaults()
}

useConditionalFields(form, [
  { fields: ['paidOn', 'amountToPay', 'discount'], visible: () => Boolean(form.values.paid) },
  { fields: ['via'], visible: () => Boolean(form.values.paid) && !income.value },
  { fields: ['wallet'], visible: () => Boolean(form.values.paid) && !onCard.value },
  { fields: ['card'], visible: () => Boolean(form.values.paid) && onCard.value },
])

onMounted(() => {
  if (updating.value) {
    return loadOptions()
  }
})
</script>

<template>
  <FormCard
    :title="updating ? $t('movement.form.title-edit') : $t('movement.form.title-new')"
    :description="updating ? form.values.name : undefined"
    :loading="loadingRecord"
    :submitting="submitting"
    :dirty="dirty"
    :messages="messages"
    :fields="fields"
    :submit-label="submitLabel"
    :submit-blocked="invoiceMissing"
    @submit="onSubmit"
    @back="changeToList"
  >
    <template #before>
      <Alert v-if="invoiceMissing" variant="destructive" data-slot="no-open-invoice">
        <CircleAlert />
        <AlertTitle>
          {{
            $t('movement.form.no-open-invoice', {
              card: selectedCard?.name,
              period: selectedPeriod?.name,
            })
          }}
        </AlertTitle>
        <AlertDescription>{{ $t('movement.form.no-open-invoice-hint') }}</AlertDescription>
      </Alert>
    </template>
    <FormSection
      :title="$t('movement.sections.type')"
      :description="updating ? $t('movement.form.type-hint') : undefined"
    >
      <SegmentedField name="type" :options="typeChoices" :disabled="updating" />
    </FormSection>
    <FormSection :title="$t('movement.sections.identification')">
      <InputField
        name="name"
        :label="$t('movement.form.name')"
        :placeholder="$t(`movement.form.name-example.${typeKey}`)"
        required
      />
      <MoneyField
        name="value"
        :label="$t('movement.form.value')"
        :hint="$t('movement.form.value-hint')"
        required
      />
      <InputField
        name="dueDate"
        type="date"
        :label="$t('movement.form.due-date')"
        :hint="$t('movement.form.due-date-hint')"
        mono
      />
      <SelectField
        name="financialPeriod"
        :label="$t('movement.form.period')"
        :options="periodChoices"
        :hint="$t('movement.form.period-hint')"
        required
      />
    </FormSection>
    <FormSection
      :title="$t('movement.sections.classification')"
      :description="$t(`movement.sections.classification-help.${typeKey}`)"
    >
      <ComboboxField
        name="costCenter"
        :label="$t('movement.form.cost-center')"
        :options="costCenterChoices"
        :search-placeholder="$t('cost-center.combobox.search')"
        :empty-message="$t('cost-center.combobox.empty')"
        :loading="options.loading.value"
        required
      />
      <ComboboxField
        name="classification"
        :label="$t(`movement.form.classification-of.${typeKey}`)"
        :options="classificationChoices"
        :search-placeholder="$t('classification.combobox.search')"
        :empty-message="$t('classification.combobox.empty')"
        :loading="options.loading.value"
        required
      />
    </FormSection>
    <FormSection
      v-if="!updating"
      :title="$t('movement.sections.payment')"
      :description="$t('movement.sections.payment-help')"
      columns="md:grid-cols-3"
    >
      <StatusToggle
        name="paid"
        :label="$t(income ? 'movement.form.paid-income' : 'movement.form.paid')"
        heading=""
        class="md:col-span-3"
      />
      <template v-if="form.values.paid">
        <SegmentedField
          v-if="!income"
          name="via"
          :label="$t('movement.form.paid-by')"
          :options="viaChoices"
          class="md:col-span-3"
          required
        />
        <SelectField
          v-if="!onCard"
          name="wallet"
          :label="$t('movement.form.wallet')"
          :options="walletChoices"
          class="md:col-span-3"
          required
        />
        <SelectField
          v-else
          name="card"
          :label="$t('movement.form.card')"
          :options="cardChoices"
          class="md:col-span-3"
          required
        />
        <InputField name="paidOn" type="date" :label="$t('movement.form.paid-on')" mono required />
        <MoneyField
          name="amountToPay"
          :label="$t(income ? 'movement.pay.amount-to-receive' : 'movement.pay.amount-to-pay')"
          required
        />
        <MoneyField name="discount" :label="$t('movement.form.discount')" />
      </template>
    </FormSection>
  </FormCard>
</template>
