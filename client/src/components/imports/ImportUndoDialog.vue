<script setup lang="ts">
import { Undo2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import type { ImportView } from '@/types'

const props = defineProps<{
  open: boolean
  item: ImportView
  messages: string[]
  loading: boolean
}>()

defineEmits<{ close: []; confirm: [] }>()

const { t } = useI18n()

const effects = computed(() => {
  const { result, target } = props.item
  const card = target === 'CARD'
  const prefix = `imports.saved.undo.${card ? 'card' : 'wallet'}`
  const extra = card ? result.recurring : result.transfers
  return [
    t(`${prefix}.created`, result.created),
    t(`${prefix}.linked`, result.linked),
    ...(extra > 0 ? [t(`${prefix}.extra`, extra)] : []),
    ...(result.compartments > 0 ? [t(`${prefix}.compartments`, result.compartments)] : []),
    ...(card ? [] : [t(`${prefix}.note`)]),
  ]
})
</script>

<template>
  <ActionDialog
    :open="open"
    :title="$t('imports.saved.undo.title', { file: item.fileName })"
    description-hidden
    :messages="messages"
    :confirm-label="$t('imports.saved.undo.confirm')"
    :confirm-icon="Undo2"
    :loading="loading"
    data-slot="undo-dialog"
    @close="$emit('close')"
    @confirm="$emit('confirm')"
  >
    <ul class="text-muted-foreground grid list-disc gap-1 pl-5 text-sm" data-slot="undo-effects">
      <li v-for="effect in effects" :key="effect">{{ effect }}</li>
    </ul>
  </ActionDialog>
</template>
