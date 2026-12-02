<script setup lang="ts">
import { Banknote, X } from 'lucide-vue-next'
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
    class="bg-muted sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 md:px-5"
    data-slot="selection-bar"
  >
    <span class="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm">
      <b class="font-semibold">{{ t('movement.selection.selected', { count }, count) }}</b>
      <span class="text-muted-foreground">·</span>
      <span v-if="mixed">
        {{ t('movement.selection.expenses', { count: expenses }, expenses) }}
        · {{ t('movement.selection.incomes', { count: incomes }, incomes) }}
      </span>
      <CurrencyDisplay v-else :value="total" :tone="receiving ? 'income' : 'expense'" />
    </span>
    <div class="flex flex-wrap items-center gap-2 max-md:basis-full">
      <Button
        type="button"
        variant="ghost"
        class="text-muted-foreground"
        @mousedown.prevent
        @click="emit('clear')"
      >
        <X />{{ t('movement.selection.clear') }}
      </Button>
      <span
        :title="mixed ? t('movement.selection.mixed-hint') : undefined"
        class="max-md:min-w-max max-md:flex-1"
        data-slot="pay-wrapper"
      >
        <Button
          type="button"
          class="max-md:w-full"
          :disabled="mixed || loading"
          @click="emit('pay')"
        >
          <Banknote />{{
            t(receiving ? 'movement.selection.receive-all' : 'movement.selection.pay-all')
          }}
        </Button>
      </span>
    </div>
  </div>
</template>
