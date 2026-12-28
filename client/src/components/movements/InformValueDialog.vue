<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import MoneyField from '@/components/forms/MoneyField.vue'
import { useLastPresent } from '@/composables/useLastPresent'
import { informValueSchema } from '@/schemas/informValueSchema'
import { focusFirstInvalidControl } from '@/utils/focusFirstControl'

interface EstimatedMovement {
  id: string
  name: string
  value: number
}

const props = defineProps<{
  movement: EstimatedMovement | null
  loading: boolean
  messages: string[]
}>()

const emit = defineEmits<{ close: []; confirm: [movement: EstimatedMovement, value: number] }>()

const { t } = useI18n()

const shownMovement = useLastPresent(() => props.movement)

function initialValues() {
  return { value: shownMovement.value?.value }
}

const form = useForm({
  validationSchema: informValueSchema,
  initialValues: initialValues(),
  keepValuesOnUnmount: true,
})

watch(
  () => props.movement,
  (movement) => {
    if (movement) {
      form.resetForm({ values: initialValues() })
    }
  },
)

const submit = form.handleSubmit(
  (values) => {
    if (!props.loading) {
      emit('confirm', props.movement as EstimatedMovement, values.value as number)
    }
  },
  () => nextTick(focusFirstInvalidControl),
)
</script>

<template>
  <ActionDialog
    :open="movement !== null"
    :title="t('movement.inform-value.title', { name: shownMovement?.name })"
    :description="shownMovement?.name"
    description-hidden
    :messages="messages"
    :confirm-label="t('movement.pay.confirm')"
    :confirm-icon="Check"
    :loading="loading"
    form
    @close="emit('close')"
    @confirm="submit"
  >
    <MoneyField name="value" :label="t('movement.inform-value.value')" required />
  </ActionDialog>
</template>
