<script setup lang="ts">
import { FileUp, ReceiptText, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'

const props = withDefaults(
  defineProps<{
    period: { name: string } | null
    launched: number
    undoableImports?: number
    loading: boolean
    messages?: string[]
    refused?: boolean
  }>(),
  { messages: () => [], undoableImports: 0, refused: false },
)

const emit = defineEmits<{ close: []; confirm: []; viewMovements: []; viewImports: [] }>()

const { t } = useI18n()

const shown = ref(props.period)

watch(
  () => props.period,
  (period) => {
    if (period) {
      shown.value = period
    }
  },
)

const action = computed(() => {
  if (props.refused) {
    return {
      cancelLabel: t('form.close'),
      variant: 'default' as const,
      removes: false,
      run: () => undefined,
    }
  }
  if (props.undoableImports > 0) {
    return {
      description: t(
        'financial-period.remove.with-imports',
        { count: props.undoableImports },
        props.undoableImports,
      ),
      label: t('financial-period.actions.view-imports'),
      icon: FileUp,
      variant: 'default' as const,
      removes: false,
      run: () => emit('viewImports'),
    }
  }
  if (props.launched > 0) {
    return {
      description: t(
        'financial-period.remove.with-movements',
        { count: props.launched },
        props.launched,
      ),
      label: t('financial-period.actions.view-movements'),
      icon: ReceiptText,
      variant: 'default' as const,
      removes: false,
      run: () => emit('viewMovements'),
    }
  }
  return {
    description: t('financial-period.remove.description'),
    label: t('crud.actions.remove'),
    icon: Trash2,
    variant: 'destructive' as const,
    removes: true,
    run: () => emit('confirm'),
  }
})
</script>

<template>
  <ActionDialog
    :open="period !== null"
    :title="$t('financial-period.remove.title', { name: shown?.name })"
    :description="action.description"
    :messages="messages"
    :confirm-label="action.label"
    :confirm-icon="action.icon"
    :confirm-variant="action.variant"
    :cancel-label="action.cancelLabel"
    :loading="action.removes && loading"
    @close="emit('close')"
    @confirm="action.run()"
  />
</template>
