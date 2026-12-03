<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import type { ImportCandidateView } from '@/types'
import { periodMonth } from '@/utils/invoices'

defineProps<{ open: boolean; items: ImportCandidateView[] }>()

defineEmits<{ close: [] }>()

const { t } = useI18n()

function describe(item: ImportCandidateView): string {
  return [
    t('imports.draft.recurring.open'),
    item.financialPeriod && periodMonth(item.financialPeriod.name),
  ]
    .filter(Boolean)
    .join(', ')
}
</script>

<template>
  <ActionDialog
    :open="open"
    :title="$t('imports.draft.recurring.title')"
    :description="$t('imports.draft.recurring.alert', items.length)"
    description-hidden
    width="lg"
    :cancel-label="$t('imports.draft.close')"
    @close="$emit('close')"
  >
    <ul class="divide-border divide-y text-sm" data-slot="unlinked-list">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex items-baseline justify-between gap-4 py-2"
      >
        <span class="grid">
          <span class="font-medium">{{ item.name }}</span>
          <span class="text-muted-foreground text-xs">{{ describe(item) }}</span>
        </span>
        <CurrencyDisplay :value="item.value" />
      </li>
    </ul>
  </ActionDialog>
</template>
