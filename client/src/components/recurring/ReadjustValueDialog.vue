<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import InputField from '@/components/forms/InputField.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import {
  readjustFormSchema,
  toRecurringValueForm,
  type ReadjustFormValues,
} from '@/schemas/recurringMovementSchema'
import type { RecurringValueForm } from '@/types'
import { formatBare } from '@/utils/money'

interface ReadjustableRecurringMovement {
  id: string
  name: string
  value: number
}

const props = defineProps<{
  recurringMovement: ReadjustableRecurringMovement | null
  loading: boolean
  messages: string[]
}>()

const emit = defineEmits<{
  close: []
  confirm: [recurringMovement: ReadjustableRecurringMovement, form: RecurringValueForm]
}>()

const { n } = useI18n()

const form = useForm({ validationSchema: readjustFormSchema })

const currentValue = computed(() => props.recurringMovement?.value ?? 0)
const placeholder = computed(() => formatBare(n, currentValue.value))

watch(
  () => props.recurringMovement,
  () => form.resetForm({ values: {} }),
)

const submit = form.handleSubmit((values) => {
  emit(
    'confirm',
    props.recurringMovement as ReadjustableRecurringMovement,
    toRecurringValueForm(values as ReadjustFormValues),
  )
})
</script>

<template>
  <ActionDialog
    :open="recurringMovement !== null"
    :title="$t('recurrent-movement.readjust.title', { name: recurringMovement?.name })"
    :description="$t('recurrent-movement.readjust.description')"
    width="lg"
    :messages="messages"
    :confirm-label="$t('recurrent-movement.readjust.confirm')"
    :confirm-icon="Check"
    :loading="loading"
    form
    @close="emit('close')"
    @confirm="submit"
  >
    <MoneyField
      name="value"
      :label="$t('recurrent-movement.readjust.value')"
      :placeholder="placeholder"
      :hint="$t('recurrent-movement.readjust.current', { value: $n(currentValue, 'currency') })"
      required
    />
    <InputField
      name="reason"
      :label="$t('recurrent-movement.readjust.reason')"
      :placeholder="$t('recurrent-movement.readjust.reason-example')"
      :maxlength="150"
    />
  </ActionDialog>
</template>
