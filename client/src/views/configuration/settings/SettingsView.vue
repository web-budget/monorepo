<script setup lang="ts">
import { useForm } from 'vee-validate'
import { onMounted } from 'vue'
import FormCard from '@/components/forms/FormCard.vue'
import FormSection from '@/components/forms/FormSection.vue'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useDemoMode } from '@/composables/useDemoMode'
import { useConfigurationForm } from '@/composables/useConfigurationForm'
import { useNotification } from '@/composables/useNotification'
import {
  MAXIMUM_RESERVE_MONTHS,
  MINIMUM_RESERVE_MONTHS,
  settingsFormSchema,
  toInstanceSettingsForm,
  toSettingsFormValues,
} from '@/schemas/settingsSchema'
import { useSettingsStore } from '@/stores/settings'

const store = useSettingsStore()
const { showSuccess } = useNotification()
const { demoMode } = useDemoMode()

const form = useForm({ validationSchema: settingsFormSchema })

const { messages, submitting, loadingRecord, dirty, load, onSubmit, discard } =
  useConfigurationForm({
    form,
    find: store.find,
    update: (values) => store.update(toInstanceSettingsForm(values)),
    toFormValues: toSettingsFormValues,
    onSaved: (saved) =>
      showSuccess('settings.toast.saved', 'settings.toast.saved-detail', true, {
        count: saved.reserveMonths,
      }),
  })

onMounted(load)
</script>

<template>
  <FormCard
    :title="$t('settings.title')"
    description=""
    :loading="loadingRecord"
    :submitting="submitting"
    :dirty="dirty"
    :readonly="demoMode"
    :messages="messages"
    :submit-label="$t('form.save')"
    @submit="onSubmit"
    @back="discard"
  >
    <FormSection :title="$t('settings.sections.reserve')">
      <FormField
        v-slot="{ value, errors, handleChange, handleBlur }"
        name="reserveMonths"
        :validate-on-model-update="false"
      >
        <FormItem class="max-w-xs">
          <FormLabel required>{{ $t('settings.form.reserve-months') }}</FormLabel>
          <FormControl>
            <Input
              name="reserveMonths"
              type="number"
              step="1"
              :min="MINIMUM_RESERVE_MONTHS"
              :max="MAXIMUM_RESERVE_MONTHS"
              class="w-28 font-mono"
              :model-value="value"
              @update:model-value="handleChange($event, errors.length > 0)"
              @blur="handleBlur"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormSection>
  </FormCard>
</template>
