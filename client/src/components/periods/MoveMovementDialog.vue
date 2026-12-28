<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import type { ClosingPeriodView } from '@/types'
import { formatLocalDate } from '@/utils/localDate'
import { periodLabel } from '@/utils/periods'

interface MovableMovement {
  id: string
  name: string
}

const props = withDefaults(
  defineProps<{
    movement: MovableMovement | null
    targets: ClosingPeriodView[]
    suggested: ClosingPeriodView | null
    loading: boolean
    messages?: string[]
  }>(),
  { messages: () => [] },
)

const emit = defineEmits<{
  close: []
  confirm: [movement: MovableMovement, financialPeriod: ClosingPeriodView]
}>()

const { t } = useI18n()

const chosen = ref('')

watch(
  () => props.movement,
  () => {
    chosen.value = props.suggested?.id ?? props.targets[0]?.id ?? ''
  },
)

const choices = computed(() =>
  props.targets.map((period) => ({
    value: period.id,
    label: periodLabel(t, {
      name: period.name,
      expired: period.endingAt < formatLocalDate(new Date()),
    }),
  })),
)

function confirm() {
  const target = props.targets.find((period) => period.id === chosen.value)!
  emit('confirm', props.movement as MovableMovement, target)
}
</script>

<template>
  <ActionDialog
    :open="movement !== null"
    :title="$t('period-closing.move.title', { name: movement?.name })"
    :description="movement?.name"
    description-hidden
    :messages="messages"
    :confirm-label="$t('period-closing.move.confirm')"
    :confirm-icon="ArrowRight"
    :confirm-disabled="chosen === ''"
    :loading="loading"
    @close="emit('close')"
    @confirm="confirm()"
  >
    <FilterSelect
      :label="$t('period-closing.move.period')"
      :options="choices"
      :model-value="chosen"
      @update:model-value="(value: string) => (chosen = value)"
    />
  </ActionDialog>
</template>
