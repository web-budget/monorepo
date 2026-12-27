<script lang="ts" setup>
import { Slot } from 'reka-ui'
import { computed, inject } from 'vue'
import { FORM_DESCRIPTION_INJECTION_KEY, SERVER_ERROR_ALERT_ID } from './injectionKeys'
import { useFormField } from './useFormField'

const { error, serverError, formItemId, formDescriptionId, formMessageId } = useFormField()

const described = inject(FORM_DESCRIPTION_INJECTION_KEY)!

const describedBy = computed(() => {
  const errorId = serverError.value ? SERVER_ERROR_ALERT_ID : error.value && formMessageId
  return [described.value && formDescriptionId, errorId].filter(Boolean).join(' ') || undefined
})
</script>

<template>
  <Slot
    :id="formItemId"
    data-slot="form-control"
    :aria-describedby="describedBy"
    :aria-invalid="!!error || serverError"
  >
    <slot />
  </Slot>
</template>
