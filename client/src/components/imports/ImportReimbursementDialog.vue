<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import ComboboxField from '@/components/forms/ComboboxField.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import {
  importReimbursementFormSchema,
  MAX_REIMBURSEMENT_NAME,
  toImportReimbursementForm,
  type ImportReimbursementFormValues,
} from '@/schemas/importReimbursementSchema'
import { useImportsStore } from '@/stores/imports'
import { choicesOfCostCenters, choicesByName } from '@/utils/choices'
import type { ClassificationListView, CostCenterListView, ImportView } from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { reimbursementRefusalOf } from '@/utils/imports'
import { formatBalance } from '@/utils/money'

const props = defineProps<{
  open: boolean
  item: ImportView
  costCenters: CostCenterListView[]
  classifications: ClassificationListView[]
}>()

const emit = defineEmits<{ close: []; failed: [messages: string[]] }>()

const { n, t } = useI18n()

const store = useImportsStore()
const errors = useServerErrors()
const lateErrors = useServerErrors()
const stillMounted = useStillMounted()
const form = useForm({ validationSchema: importReimbursementFormSchema })

const editing = ref(false)
const costCenterOptions = computed(() => choicesOfCostCenters(props.costCenters))
const classificationOptions = computed(() =>
  choicesByName(props.classifications.filter((classification) => classification.type === 'INCOME')),
)

function activeOption(options: { value: string }[], id: string | undefined) {
  return options.some((option) => option.value === id) ? (id as string) : ''
}

function initialValues() {
  const { reimbursement, reimbursementDefaults } = props.item
  const costCenterOf = (id: string | undefined) => activeOption(costCenterOptions.value, id)
  const classificationOf = (id: string | undefined) => activeOption(classificationOptions.value, id)
  return reimbursement
    ? {
        name: reimbursement.name,
        value: reimbursement.value,
        costCenter: costCenterOf(reimbursement.costCenter.id),
        classification: classificationOf(reimbursement.classification.id),
      }
    : {
        name: reimbursementDefaults?.name ?? '',
        value: undefined,
        costCenter: costCenterOf(reimbursementDefaults?.costCenter?.id),
        classification: classificationOf(reimbursementDefaults?.classification?.id),
      }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      editing.value = props.item.reimbursement != null
      errors.clear()
      form.resetForm({ values: initialValues() })
    }
  },
  { immediate: true },
)

async function showFailure(error: unknown, about: string) {
  const isOpen = () => props.open
  const refusal = reimbursementRefusalOf(error)
  if (!refusal) {
    const failure = () => Promise.reject(error)
    if (isOpen()) {
      await errors.run(failure)
      return
    }
    await lateErrors.run(failure, about)
    if (lateErrors.messages.value.length > 0) {
      emit('failed', lateErrors.messages.value)
    }
    return
  }
  markHandled(error)
  const message = t('imports.reimbursement.exceeds', {
    invoiceAfterSave: formatBalance(n, refusal.invoiceAfterSave),
  })
  if (isOpen()) {
    form.setFieldError('value', message)
  } else {
    emit('failed', [`${about}: ${message}`])
  }
}

const submit = form.handleSubmit(async (submitted) => {
  const { id, fileName } = props.item
  errors.clear()
  try {
    await store.saveReimbursement(
      id,
      toImportReimbursementForm(submitted as ImportReimbursementFormValues),
    )
    if (props.open) {
      emit('close')
    }
  } catch (error) {
    if (stillMounted()) {
      await showFailure(error, fileName)
    }
  }
})
</script>

<template>
  <ActionDialog
    :open="open"
    :title="$t(editing ? 'imports.reimbursement.edit-title' : 'imports.reimbursement.title')"
    description-hidden
    width="lg"
    :messages="errors.messages.value"
    :confirm-label="$t('form.save')"
    :confirm-icon="Check"
    :loading="store.loading"
    form
    data-slot="reimbursement-dialog"
    @close="emit('close')"
    @confirm="submit"
  >
    <InputField
      name="name"
      :label="$t('imports.reimbursement.fields.name')"
      :maxlength="MAX_REIMBURSEMENT_NAME"
      required
    />
    <MoneyField name="value" :label="$t('imports.reimbursement.fields.value')" required />
    <ComboboxField
      name="costCenter"
      :label="$t('imports.reimbursement.fields.cost-center')"
      :options="costCenterOptions"
      :placeholder="$t('imports.reimbursement.choose')"
      :search-placeholder="$t('cost-center.combobox.search')"
      :empty-message="$t('cost-center.combobox.empty')"
      required
    />
    <ComboboxField
      name="classification"
      :label="$t('imports.reimbursement.fields.classification')"
      :options="classificationOptions"
      :placeholder="$t('imports.reimbursement.choose')"
      :search-placeholder="$t('classification.combobox.search')"
      :empty-message="$t('classification.combobox.empty')"
      required
    />
  </ActionDialog>
</template>
