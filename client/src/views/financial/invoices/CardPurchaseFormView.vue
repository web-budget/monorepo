<script setup lang="ts">
import { CircleAlert, CreditCard } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import FormCard from '@/components/forms/FormCard.vue'
import FormSection from '@/components/forms/FormSection.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import ComboboxField from '@/components/forms/ComboboxField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import InstallmentPurchaseSection from '@/components/invoices/InstallmentPurchaseSection.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useActiveCards } from '@/composables/useActiveCards'
import { useConditionalFields } from '@/composables/useConditionalFields'
import { useCrudForm } from '@/composables/useCrudForm'
import { useMovementFilterOptions } from '@/composables/useMovementFilterOptions'
import { useOpenInvoice } from '@/composables/useOpenInvoice'
import {
  cardPurchaseFormDefaults,
  cardPurchaseFormSchema,
  toCardPurchaseCreateForm,
  toInstallmentRecurringForm,
  toCardPurchaseFormValues,
  toCardPurchaseUpdateForm,
} from '@/schemas/cardPurchaseSchema'
import { useCardPurchasesStore } from '@/stores/cardPurchases'
import { useRecurringMovementsStore } from '@/stores/recurringMovements'
import { choicesOfCards, choicesOfCostCenters, choicesByName } from '@/utils/choices'
import { defaultPeriod } from '@/utils/movements'
import { queryValue } from '@/utils/queryValue'
import { periodLabel } from '@/utils/periods'

const props = defineProps<{ id?: string }>()

const { t } = useI18n()
const route = useRoute()
const store = useCardPurchasesStore()
const recurringStore = useRecurringMovementsStore()
const options = useMovementFilterOptions()
const activeCards = useActiveCards()
const openInvoice = useOpenInvoice()

const form = useForm({
  validationSchema: cardPurchaseFormSchema,
  initialValues: cardPurchaseFormDefaults(),
  keepValuesOnUnmount: true,
})

const { messages, fields, submitting, loadingRecord, dirty, changeToList, onSubmit, run } =
  useCrudForm({
    routeName: 'purchases',
    entity: 'card-purchase',
    id: () => props.id,
    form,
    findOne: store.findOne,
    toFormValues: toCardPurchaseFormValues,
    create: (values) =>
      values.installmentPurchase
        ? recurringStore.create(toInstallmentRecurringForm(values))
        : store.create(toCardPurchaseCreateForm(values)),
    successTitle: (updating, values) =>
      !updating && values.installmentPurchase
        ? 'card-purchase.toast.installment-created'
        : undefined,
    successDetail: (updating, values) => {
      if (updating) {
        return 'card-purchase.toast.updated-detail'
      }
      return values.installmentPurchase
        ? 'card-purchase.toast.installment-created-detail'
        : 'card-purchase.toast.created-detail'
    },
    update: (id, values) => store.update(id, toCardPurchaseUpdateForm(values)),
    detailAfterUpdate: true,
    createDefaults,
  })

const updating = computed(() => props.id !== undefined)
const refund = computed(() => updating.value && store.purchase !== null && store.purchase.value < 0)
const title = computed(() => {
  if (refund.value) {
    return t('card-purchase.form.title-edit-refund')
  }
  return updating.value ? t('card-purchase.form.title-edit') : t('card-purchase.form.title-new')
})
const submitLabel = computed(() => {
  if (updating.value) {
    return t('form.save')
  }
  return form.values.installmentPurchase
    ? t('card-purchase.form.submit-installments')
    : t('card-purchase.form.submit')
})

async function createDefaults() {
  await optionsReady
  const requestedCard = queryValue(route.query.card)
  const card =
    activeCards.cards.value.find((candidate) => candidate.id === requestedCard) ??
    activeCards.cards.value[0]
  const openPeriods = options.periods.value.filter((period) => period.status === 'OPEN')
  const requestedPeriod = queryValue(route.query.period)
  const period =
    openPeriods.find((candidate) => candidate.id === requestedPeriod) ?? defaultPeriod(openPeriods)
  return { ...cardPurchaseFormDefaults(), card: card?.id, financialPeriod: period?.id }
}

const cardChoices = computed(() => choicesOfCards(activeCards.cards.value))
const periodChoices = computed(() =>
  options.periods.value
    .filter((period) => period.status === 'OPEN' || period.id === form.values.financialPeriod)
    .map((period) => ({
      value: period.id,
      label: periodLabel(t, { name: period.name, expired: period.expired }),
    })),
)
const costCenterChoices = computed(() => choicesOfCostCenters(options.costCenters.value))
const classificationChoices = computed(() =>
  choicesByName(
    options.classifications.value.filter((classification) => classification.type === 'EXPENSE'),
  ),
)

const selectedCard = computed(() =>
  activeCards.cards.value.find((card) => card.id === form.values.card),
)
const selectedPeriod = computed(() =>
  options.periods.value.find((period) => period.id === form.values.financialPeriod),
)
const closedInvoice = computed(() => openInvoice.existing.value)

watch(
  () => [form.values.card, form.values.financialPeriod, updating.value] as const,
  ([card, financialPeriod, editing]) =>
    openInvoice.check(editing ? null : card, editing ? null : financialPeriod),
  { immediate: true },
)

const optionsReady = run(async () => {
  await Promise.all([activeCards.load(), options.load()])
})

useConditionalFields(form, [
  {
    fields: ['installments', 'installmentValue'],
    visible: () => Boolean(form.values.installmentPurchase),
  },
])
</script>

<template>
  <FormCard
    :title="title"
    :description="updating ? form.values.name : undefined"
    :loading="loadingRecord"
    :submitting="submitting"
    :dirty="dirty"
    :messages="messages"
    :fields="fields"
    :submit-label="submitLabel"
    @submit="onSubmit"
    @back="changeToList"
  >
    <div v-if="openInvoice.missing.value" class="p-5 pb-0">
      <Alert variant="destructive" data-slot="no-open-invoice">
        <CircleAlert />
        <AlertTitle>
          {{
            $t(
              closedInvoice
                ? 'card-purchase.closed-invoice.title'
                : 'card-purchase.closed-invoice.title-missing',
              { card: selectedCard?.name, period: selectedPeriod?.name },
            )
          }}
        </AlertTitle>
        <AlertDescription>{{ $t('card-purchase.closed-invoice.description') }}</AlertDescription>
        <Button
          v-if="closedInvoice"
          as-child
          type="button"
          variant="outline"
          size="sm"
          class="col-start-2 mt-1.5 w-fit"
        >
          <RouterLink :to="{ name: 'invoices.detail', params: { id: closedInvoice.id } }">
            <CreditCard />{{ $t('card-purchase.closed-invoice.action') }}
          </RouterLink>
        </Button>
      </Alert>
    </div>
    <FormSection :title="$t('card-purchase.sections.card')">
      <SelectField
        name="card"
        :label="$t('card-purchase.form.card')"
        :options="cardChoices"
        :disabled="updating"
        required
      />
      <SelectField
        name="financialPeriod"
        :label="$t('card-purchase.form.period')"
        :options="periodChoices"
        :disabled="updating"
        required
      />
    </FormSection>
    <FormSection :title="$t('card-purchase.sections.purchase')">
      <InputField
        name="name"
        :label="$t('card-purchase.form.name')"
        :placeholder="$t('card-purchase.form.name-example')"
        class="md:col-span-2"
        required
      />
      <InputField
        name="purchasedOn"
        type="date"
        :label="$t('card-purchase.form.purchased-on')"
        mono
        required
      />
      <MoneyField
        name="value"
        :label="$t(refund ? 'card-purchase.form.refund-value' : 'card-purchase.form.value')"
        required
      />
      <ComboboxField
        name="costCenter"
        :label="$t('card-purchase.form.cost-center')"
        :options="costCenterChoices"
        :search-placeholder="$t('cost-center.combobox.search')"
        :empty-message="$t('cost-center.combobox.empty')"
        :loading="options.loading.value"
        required
      />
      <ComboboxField
        name="classification"
        :label="$t('card-purchase.form.classification')"
        :options="classificationChoices"
        :search-placeholder="$t('classification.combobox.search')"
        :empty-message="$t('classification.combobox.empty')"
        :loading="options.loading.value"
        required
      />
    </FormSection>
    <InstallmentPurchaseSection v-if="!updating" />
  </FormCard>
</template>
