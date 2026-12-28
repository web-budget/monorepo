<script setup lang="ts">
import { computed, useSlots, type Component } from 'vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import { Button, type ButtonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    descriptionHidden?: boolean
    width?: 'md' | 'lg'
    messages?: string[]
    confirmLabel?: string
    confirmIcon?: Component
    confirmVariant?: ButtonVariants['variant']
    confirmDisabled?: boolean
    loading?: boolean
    dismissDisabled?: boolean
    cancelLabel?: string
    form?: boolean
  }>(),
  {
    description: undefined,
    descriptionHidden: false,
    width: 'md',
    messages: () => [],
    confirmLabel: undefined,
    confirmIcon: undefined,
    confirmVariant: 'default',
    confirmDisabled: false,
    loading: false,
    dismissDisabled: false,
    cancelLabel: undefined,
    form: false,
  },
)

const emit = defineEmits<{ close: []; confirm: [] }>()

const widthClass = computed(() => (props.width === 'lg' ? 'sm:max-w-lg' : 'sm:max-w-md'))
const slots = useSlots()
const hiddenDescription = computed(
  () => props.descriptionHidden || (!props.description && !slots.description),
)
</script>

<template>
  <Dialog :open="open" @update:open="dismissDisabled ? undefined : emit('close')">
    <DialogContent :class="widthClass" :close-disabled="dismissDisabled" v-bind="$attrs">
      <component
        :is="form ? 'form' : 'div'"
        class="flex flex-col gap-4"
        :novalidate="form || undefined"
        @submit.prevent="emit('confirm')"
      >
        <DialogHeader>
          <DialogTitle class="pr-6">{{ title }}</DialogTitle>
          <DialogDescription :class="{ 'sr-only': hiddenDescription }">
            <slot name="description">{{ description || title }}</slot>
          </DialogDescription>
        </DialogHeader>
        <ServerErrorAlert :messages="messages" />
        <slot />
        <DialogFooter>
          <slot name="footer">
            <Button
              type="button"
              variant="outline"
              :disabled="dismissDisabled"
              @mousedown.prevent
              @click="emit('close')"
            >
              {{ cancelLabel ?? $t('form.cancel') }}
            </Button>
            <Button
              v-if="confirmLabel"
              :type="form ? 'submit' : 'button'"
              :variant="confirmVariant"
              :disabled="loading || confirmDisabled"
              @click="form ? undefined : emit('confirm')"
            >
              <component :is="confirmIcon" v-if="confirmIcon" />{{ confirmLabel }}
            </Button>
          </slot>
        </DialogFooter>
      </component>
    </DialogContent>
  </Dialog>
</template>
