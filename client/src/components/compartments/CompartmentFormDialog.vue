<script setup lang="ts">
import { Check, Plus } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, nextTick, watch } from 'vue'
import { useConditionalFields } from '@/composables/useConditionalFields'
import ActionDialog from '@/components/common/ActionDialog.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import {
  COMPARTMENT_TYPES,
  compartmentFormSchema,
  isGoal,
  toCompartmentFormValues,
  type CompartmentFormValues,
} from '@/schemas/compartmentSchema'
import type { CompartmentView } from '@/types'
import { typeOptions } from '@/utils/typeLabels'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  open: boolean
  walletName: string
  compartment: CompartmentView | null
  loading: boolean
  messages: string[]
  fieldErrors: Record<string, string>
}>()

const emit = defineEmits<{ close: []; submit: [values: CompartmentFormValues] }>()

const BLANK_VALUES = {
  name: '',
  type: undefined,
  description: '',
  targetValue: null,
  targetDate: '',
} as never

const { t } = useI18n()

const form = useForm({ validationSchema: compartmentFormSchema, keepValuesOnUnmount: true })

const editing = computed(() => props.compartment !== null)
const goal = computed(() => isGoal((form.values as Partial<CompartmentFormValues>).type))
const descriptionLength = computed(
  () => ((form.values as Partial<CompartmentFormValues>).description as string).length,
)
const typeChoices = computed(() => typeOptions('compartment', COMPARTMENT_TYPES, t))

watch(
  () => [props.open, props.compartment],
  async () => {
    form.resetForm({
      values: props.compartment ? toCompartmentFormValues(props.compartment) : BLANK_VALUES,
    })
    await nextTick()
    document.querySelector<HTMLInputElement>('[data-slot="compartment-form"] input')?.focus()
  },
  { immediate: true },
)

watch(
  () => props.fieldErrors,
  (errors) => form.setErrors(errors),
)

useConditionalFields(form, [
  { fields: ['description', 'targetValue', 'targetDate'], visible: () => goal.value },
])

const submit = form.handleSubmit((values) => {
  emit('submit', values as CompartmentFormValues)
})
</script>

<template>
  <ActionDialog
    :open="open"
    :title="
      compartment
        ? $t('compartment.form.title-editing', { name: compartment.name })
        : $t('compartment.form.title-new')
    "
    :description="walletName"
    description-hidden
    width="lg"
    :messages="messages"
    :confirm-label="editing ? $t('compartment.form.save') : $t('compartment.form.create')"
    :confirm-icon="editing ? Check : Plus"
    :loading="loading"
    form
    data-slot="compartment-form"
    @close="emit('close')"
    @confirm="submit"
  >
    <InputField name="name" :label="$t('compartment.form.name')" :maxlength="150" required />
    <SelectField
      name="type"
      :label="$t('compartment.form.type')"
      :options="typeChoices"
      :placeholder="$t('compartment.form.type-placeholder')"
      :disabled="editing"
      :required="!editing"
    />
    <template v-if="goal">
      <div class="grid gap-1">
        <InputField
          name="description"
          :label="$t('compartment.form.description')"
          :maxlength="150"
          multiline
        />
        <span class="text-muted-foreground justify-self-end font-mono text-[11px]">
          {{ descriptionLength }}/150
        </span>
      </div>
      <div class="grid grid-cols-2 items-start gap-3">
        <MoneyField name="targetValue" :label="$t('compartment.form.target-value')" />
        <InputField
          name="targetDate"
          type="date"
          mono
          :label="$t('compartment.form.target-date')"
        />
      </div>
    </template>
  </ActionDialog>
</template>
