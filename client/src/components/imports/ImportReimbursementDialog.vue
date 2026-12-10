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
import {
  importReimbursementFormSchema,
  MAX_REIMBURSEMENT_NAME,
  toImportReimbursementForm,
  type ImportReimbursementFormValues,
} from '@/schemas/importReimbursementSchema'
import { useImportsStore } from '@/stores/imports'
import type { ClassificationListView, CostCenterListView, ImportView } from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { reimbursementRefusalOf } from '@/utils/imports'

const props = defineProps<{
  open: boolean
  item: ImportView
  costCenters: CostCenterListView[]
  classifications: ClassificationListView[]
}>()

const emit = defineEmits<{ close: [] }>()

const { n, t } = useI18n()

const store = useImportsStore()
const errors = useServerErrors()
const form = useForm({ validationSchema: importReimbursementFormSchema })

const editing = ref(false)
const costCenterOptions = computed(() =>
  props.costCenters.map((costCenter) => ({ value: costCenter.id, label: costCenter.fullName })),
)
const classificationOptions = computed(() =>
  props.classifications
    .filter((classification) => classification.type === 'INCOME')
    .map((classification) => ({ value: classification.id, label: classification.name })),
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

const submit = form.handleSubmit(async (submitted) => {
  errors.clear()
  try {
    await store.saveReimbursement(
      props.item.id,
      toImportReimbursementForm(submitted as ImportReimbursementFormValues),
    )
    emit('close')
  } catch (error) {
    const refusal = reimbursementRefusalOf(error)
    if (refusal) {
      markHandled(error)
      form.setFieldError(
        'value',
        t('imports.reimbursement.exceeds', {
          invoiceAfterSave: n(refusal.invoiceAfterSave, 'currency'),
        }),
      )
    } else {
      await errors.run(() => Promise.reject(error))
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
