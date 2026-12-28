<script setup lang="ts">
import { ReceiptText, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'

const props = withDefaults(
  defineProps<{
    period: { name: string } | null
    launched: number
    loading: boolean
    messages?: string[]
  }>(),
  { messages: () => [] },
)

const emit = defineEmits<{ close: []; confirm: []; viewMovements: [] }>()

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

const hasMovements = computed(() => props.launched > 0)
const description = computed(() =>
  hasMovements.value
    ? t('financial-period.remove.with-movements', { count: props.launched }, props.launched)
    : t('financial-period.remove.description'),
)
</script>

<template>
  <ActionDialog
    :open="period !== null"
    :title="$t('financial-period.remove.title', { name: shown?.name })"
    :description="description"
    :messages="messages"
    :confirm-label="
      hasMovements ? $t('financial-period.actions.view-movements') : $t('crud.actions.remove')
    "
    :confirm-icon="hasMovements ? ReceiptText : Trash2"
    :confirm-variant="hasMovements ? 'default' : 'destructive'"
    :loading="!hasMovements && loading"
    @close="emit('close')"
    @confirm="hasMovements ? emit('viewMovements') : emit('confirm')"
  />
</template>
