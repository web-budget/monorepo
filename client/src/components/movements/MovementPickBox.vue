<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Checkbox } from '@/components/ui/checkbox'
import type { MovementListView } from '@/types'
import { notPickableReason } from '@/utils/batchPayment'

const props = defineProps<{
  movement: Pick<MovementListView, 'name' | 'status' | 'invoicePayment'>
  picked: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()

const { t } = useI18n()

const reason = computed(() => notPickableReason(props.movement))
</script>

<template>
  <span
    class="inline-flex"
    data-slot="pick-box"
    :title="reason ? t(`movement.selection.not-pickable.${reason}`) : undefined"
    @click.stop.prevent
  >
    <Checkbox
      :model-value="picked"
      :disabled="reason !== null"
      :aria-label="t('movement.selection.select-row', { name: movement.name })"
      @update:model-value="emit('toggle')"
    />
  </span>
</template>
