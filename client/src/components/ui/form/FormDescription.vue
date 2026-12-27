<script lang="ts" setup>
import { inject, onBeforeUnmount, onMounted, type HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { FORM_DESCRIPTION_INJECTION_KEY } from './injectionKeys'
import { useFormField } from './useFormField'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()

const { formDescriptionId } = useFormField()
const described = inject(FORM_DESCRIPTION_INJECTION_KEY)!

onMounted(() => (described.value = true))
onBeforeUnmount(() => (described.value = false))
</script>

<template>
  <p
    :id="formDescriptionId"
    data-slot="form-description"
    :class="cn('text-muted-foreground text-xs', props.class)"
  >
    <slot />
  </p>
</template>
