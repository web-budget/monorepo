<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Button } from '@/components/ui/button'

const props = defineProps<{
  expenses: number
  incomes: number
  total: number
  loading?: boolean
}>()

const emit = defineEmits<{ clear: []; pay: [] }>()

const { t } = useI18n()

const count = computed(() => props.expenses + props.incomes)
const mixed = computed(() => props.expenses > 0 && props.incomes > 0)
const receiving = computed(() => props.incomes > 0 && props.expenses === 0)
</script>

<template>
  <div
    class="bg-muted sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-5 py-3"
    data-slot="selection-bar"
  >
    <span class="text-sm">
      <b v-if="mixed">
        {{ t('movement.selection.expenses', { count: expenses }, expenses) }}
        · {{ t('movement.selection.incomes', { count: incomes }, incomes) }}
      </b>
      <b v-else>{{ t('movement.selection.selected', { count }, count) }}</b>
      · <CurrencyDisplay :value="total" />
    </span>
    <div class="flex gap-2">
      <Button type="button" variant="outline" @mousedown.prevent @click="emit('clear')">
        {{ t('movement.selection.clear') }}
      </Button>
      <span :title="mixed ? t('movement.selection.mixed-hint') : undefined" data-slot="pay-wrapper">
        <Button type="button" :disabled="mixed || loading" @click="emit('pay')">
          <Check />{{ t(receiving ? 'movement.actions.receive' : 'movement.actions.pay') }}
        </Button>
      </span>
    </div>
  </div>
</template>
