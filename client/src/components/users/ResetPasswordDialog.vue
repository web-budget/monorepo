<script setup lang="ts">
import { useForm } from 'vee-validate'
import { watch } from 'vue'
import ActionDialog from '@/components/common/ActionDialog.vue'
import PasswordInput from '@/components/forms/PasswordInput.vue'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { userPasswordFormSchema } from '@/schemas/userSchema'
import { useUsersAdminStore } from '@/stores/usersAdmin'
import type { UserView } from '@/types'

const props = defineProps<{ user: UserView | null }>()

const emit = defineEmits<{ close: []; failed: [messages: string[]] }>()

const store = useUsersAdminStore()
const { showSuccess } = useNotification()
const errors = useServerErrors()
const lateErrors = useServerErrors()
const { answer } = useDialogAnswers(lateErrors)

const form = useForm({ validationSchema: userPasswordFormSchema })

watch(
  () => props.user,
  () => {
    form.resetForm()
    errors.clear()
  },
)

const onSubmit = form.handleSubmit(async (values) => {
  const user = props.user as UserView
  const isOpen = () => props.user?.id === user.id
  lateErrors.clear()
  const updated = await answer(
    () => store.updatePassword(user.id, { temporary: true, password: values.password }),
    { errors, isOpen, about: user.name },
  )
  if (updated) {
    showSuccess('users.toast.password-reset', 'users.toast.password-reset-detail', true, {
      name: user.name,
    })
    if (isOpen()) {
      emit('close')
    }
  } else if (lateErrors.messages.value.length > 0) {
    emit('failed', lateErrors.messages.value)
  }
})
</script>

<template>
  <ActionDialog
    :open="user !== null"
    :title="$t('users.password.title', { name: user?.name })"
    :description="$t('users.password.description')"
    width="lg"
    :messages="errors.messages.value"
    :confirm-label="$t('users.password.submit')"
    :loading="store.loading"
    form
    @close="emit('close')"
    @confirm="onSubmit"
  >
    <FormField v-slot="{ componentField }" name="password">
      <FormItem>
        <FormLabel>{{ $t('users.password.password') }}</FormLabel>
        <FormControl>
          <PasswordInput autocomplete="new-password" v-bind="componentField" />
        </FormControl>
        <FormMessage />
      </FormItem>
    </FormField>
    <FormField v-slot="{ componentField }" name="confirmation">
      <FormItem>
        <FormLabel>{{ $t('users.password.confirmation') }}</FormLabel>
        <FormControl>
          <PasswordInput autocomplete="new-password" v-bind="componentField" />
        </FormControl>
        <FormMessage />
      </FormItem>
    </FormField>
  </ActionDialog>
</template>
