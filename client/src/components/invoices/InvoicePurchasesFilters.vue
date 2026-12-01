<script setup lang="ts">
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-vue-next'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import SearchField from '@/components/listing/SearchField.vue'
import { Button } from '@/components/ui/button'
import type { DimensionOption } from '@/utils/invoicePurchases'

defineProps<{
  text: string
  costCenterOptions: DimensionOption[]
  classificationOptions: DimensionOption[]
  filtered: boolean
  groupsToggle: 'expand' | 'collapse' | null
}>()

const costCenter = defineModel<string>('costCenter', { required: true })
const classification = defineModel<string>('classification', { required: true })

const emit = defineEmits<{
  'update:text': [text: string]
  search: []
  resetSearch: []
  clear: []
  toggleGroups: []
}>()

const SELECT_CLASS =
  'max-md:min-w-0 max-md:flex-[1_1_calc(50%-0.375rem)] md:min-w-[150px] md:flex-[0_1_230px]'

function triggerClass(value: string) {
  return value ? 'data-[size=default]:h-10 border-primary' : 'data-[size=default]:h-10'
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2 md:flex-nowrap" data-slot="filters">
    <Button
      v-if="groupsToggle"
      type="button"
      variant="outline"
      class="h-10 max-md:w-10 max-md:px-0"
      :aria-label="$t(`credit-card-invoice.detail.${groupsToggle}`)"
      @click="emit('toggleGroups')"
    >
      <ChevronsUpDown v-if="groupsToggle === 'expand'" />
      <ChevronsDownUp v-else />
      <span class="max-md:hidden">{{ $t(`credit-card-invoice.detail.${groupsToggle}`) }}</span>
    </Button>
    <SearchField
      class="max-w-2xl min-w-0 flex-[1_1_calc(100%-3.25rem)] md:flex-[1_1_15rem]"
      :filter="text"
      :placeholder="$t('credit-card-invoice.detail.search-placeholder')"
      @update:filter="emit('update:text', $event)"
      @on-filter-change="emit('search')"
      @on-filter-reset="emit('resetSearch')"
    />
    <FilterSelect
      v-model="costCenter"
      hide-label
      :label="$t('credit-card-invoice.purchases.cost-center')"
      :none-label="$t('credit-card-invoice.detail.all-cost-centers')"
      :options="costCenterOptions"
      :class="SELECT_CLASS"
      :trigger-class="triggerClass(costCenter)"
    />
    <FilterSelect
      v-model="classification"
      hide-label
      :label="$t('credit-card-invoice.purchases.classification')"
      :none-label="$t('credit-card-invoice.detail.all-classifications')"
      :options="classificationOptions"
      :class="SELECT_CLASS"
      :trigger-class="triggerClass(classification)"
    />
    <Button v-if="filtered" type="button" variant="ghost" class="h-10" @click="emit('clear')">
      {{ $t('credit-card-invoice.detail.clear') }}
    </Button>
  </div>
</template>
