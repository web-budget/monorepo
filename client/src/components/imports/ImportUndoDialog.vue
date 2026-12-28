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

const { t, n } = useI18n()

const effects = computed(() => {
  const { result, target } = props.item
  const card = target === 'CARD'
  const prefix = `imports.saved.undo.${card ? 'card' : 'wallet'}`
  const extra = card ? result.recurring : result.transfers
  const paid = result.linked - result.linkedTransfers
  return [
    ...(result.created > 0 ? [t(`${prefix}.created`, result.created)] : []),
    ...(paid > 0 ? [t(`${prefix}.linked`, paid)] : []),
    ...(extra > 0 ? [t(`${prefix}.extra`, extra)] : []),
    ...(result.compartments > 0 ? [t(`${prefix}.compartments`, result.compartments)] : []),
    ...(result.linkedTransfers > 0 ? [t(`${prefix}.note`)] : []),
  ]
})
const reimbursementEffect = computed(() => {
  const { reimbursement } = props.item
  return reimbursement?.movement
    ? t('imports.saved.undo.card.reimbursement', {
        name: reimbursement.name,
        value: n(reimbursement.value, 'currency'),
      })
    : null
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
    <ul
      v-if="effects.length > 0 || reimbursementEffect"
      class="text-muted-foreground grid list-disc gap-1 pl-5 text-sm"
      data-slot="undo-effects"
    >
      <li v-for="effect in effects" :key="effect">{{ effect }}</li>
      <li v-if="reimbursementEffect" class="text-foreground" data-slot="reimbursement-effect">
        {{ reimbursementEffect }}
      </li>
    </ul>
  </ActionDialog>
</template>
