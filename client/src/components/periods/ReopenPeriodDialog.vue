<script setup lang="ts">
import { Check, Info, LockOpen } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import ActionDialog from '@/components/common/ActionDialog.vue'

const props = withDefaults(
  defineProps<{ period: { name: string } | null; loading: boolean; messages?: string[] }>(),
  { messages: () => [] },
)

const emit = defineEmits<{ close: []; confirm: [] }>()

const shown = ref(props.period)

watch(
  () => props.period,
  (period) => {
    if (period) {
      shown.value = period
    }
  },
)

const effects = [
  { key: 'erases-result', icon: Check, tone: 'text-income' },
  { key: 'unfreezes', icon: Check, tone: 'text-income' },
  { key: 'invoices-closed-by-hand', icon: Info, tone: 'text-muted-foreground' },
  { key: 'empty-invoices', icon: Info, tone: 'text-muted-foreground' },
]
</script>

<template>
  <ActionDialog
    :open="period !== null"
    :title="$t('period-closing.reopen.title', { name: shown?.name })"
    :description="$t('period-closing.reopen.description')"
    :messages="messages"
    :confirm-label="$t('period-closing.reopen.confirm')"
    :confirm-icon="LockOpen"
    :loading="loading"
    @close="emit('close')"
    @confirm="emit('confirm')"
  >
    <ul class="grid gap-2 text-sm" data-slot="reopen-effects">
      <li v-for="effect in effects" :key="effect.key" class="flex gap-2">
        <component :is="effect.icon" :class="['mt-0.5 size-4 shrink-0', effect.tone]" />
        <span>{{ $t(`period-closing.reopen.${effect.key}`) }}</span>
      </li>
    </ul>
  </ActionDialog>
</template>
