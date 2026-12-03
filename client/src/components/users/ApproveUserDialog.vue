<script setup lang="ts">
import { useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import RoleSelectField from '@/components/users/RoleSelectField.vue'
import { sortRoles } from '@/components/users/roles'
import { approveFormSchema } from '@/schemas/userSchema'
import type { UserView } from '@/types'

const props = defineProps<{
  user: UserView | null
  roles: string[]
  loading: boolean
  messages: string[]
}>()

const emit = defineEmits<{ close: []; approve: [user: UserView, roles: string[]] }>()

const { t } = useI18n()

const form = useForm({
  validationSchema: approveFormSchema,
  initialValues: { roles: [] as string[] },
})

const roleOptions = computed(() =>
  sortRoles(props.roles).map((role) => ({
    value: role,
    label: t(`users.role.${role.toLowerCase()}`),
    description: t(`users.role-description.${role.toLowerCase()}`),
  })),
)

watch(
  () => props.user,
  (user) => form.resetForm({ values: { roles: user?.authorities ?? [] } }),
)

const submit = form.handleSubmit((values) => {
  emit('approve', props.user as UserView, values.roles)
})
</script>

<template>
  <ActionDialog
    :open="user !== null"
    :title="$t('users.approve.title', { name: user?.name })"
    :description="$t('users.approve.description', { email: user?.email })"
    :messages="messages"
    :confirm-label="$t('users.approve.action')"
    :loading="loading"
    form
    @close="emit('close')"
    @confirm="submit"
  >
    <RoleSelectField name="roles" :label="$t('users.form.roles')" :options="roleOptions" />
  </ActionDialog>
</template>
