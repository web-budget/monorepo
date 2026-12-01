import { computed, ref, watch, type Ref } from 'vue'
import { useListFilters } from '@/composables/useListFilters'
import type { CardPurchaseListView } from '@/types'
import {
  dimensionOptions,
  filterPurchases,
  groupPurchases,
  hasPurchaseFilter,
  sumPurchases,
  subtotalsBy,
  type PurchaseDimension,
  type PurchaseFilters,
} from '@/utils/invoicePurchases'
import { createPageRequest } from '@/utils/pageRequest'
import type { ExtraQuery } from '@/utils/listQuery'

export const INVOICE_PURCHASE_FILTER_KEYS = ['costCenter', 'classification', 'groupBy']

const GROUP_BY_CLASSIFICATION = 'classification'

function sanitize(values: ExtraQuery): ExtraQuery {
  const { groupBy, ...rest } = values
  return groupBy === GROUP_BY_CLASSIFICATION ? { ...rest, groupBy } : rest
}

function known(options: { value: string }[], value: string | undefined): string {
  return options.some((option) => option.value === value) ? (value as string) : ''
}

export function useInvoicePurchaseFilters(purchases: Ref<CardPurchaseListView[]>) {
  const pageRequest = ref(createPageRequest({ status: 'ALL' }))
  const extra = ref<ExtraQuery>({})
  const draftText = ref('')
  const expanded = ref<string[]>([])

  const { writeRoute } = useListFilters({
    pageRequest,
    initialStatus: 'ALL',
    statuses: ['ALL'],
    sortFields: [],
    extra: { keys: INVOICE_PURCHASE_FILTER_KEYS, values: extra, sanitize },
    onExternalChange: () => {
      draftText.value = pageRequest.value.filterText
    },
  })

  draftText.value = pageRequest.value.filterText

  const dimension = computed<PurchaseDimension>(() =>
    extra.value.groupBy === GROUP_BY_CLASSIFICATION ? 'classification' : 'costCenter',
  )
  const costCenterOptions = computed(() => dimensionOptions(purchases.value, 'costCenter'))
  const classificationOptions = computed(() => dimensionOptions(purchases.value, 'classification'))
  const filters = computed<PurchaseFilters>(() => ({
    text: pageRequest.value.filterText,
    costCenter: known(costCenterOptions.value, extra.value.costCenter),
    classification: known(classificationOptions.value, extra.value.classification),
  }))
  const filtered = computed(() => hasPurchaseFilter(filters.value))
  const visible = computed(() => filterPurchases(purchases.value, filters.value))
  const groups = computed(() => groupPurchases(visible.value, dimension.value))
  const subtotals = computed(() => subtotalsBy(purchases.value, filters.value, dimension.value))
  const sum = computed(() => sumPurchases(visible.value))

  const groupsToggle = computed(() => {
    if (groups.value.length === 0) {
      return null
    }
    return expanded.value.length === 0 ? ('expand' as const) : ('collapse' as const)
  })

  function syncGroups() {
    expanded.value = filtered.value ? groups.value.map((group) => group.id) : []
  }

  watch(() => [filters.value, dimension.value, purchases.value], syncGroups, { immediate: true })

  function setExtra(key: string, value: string) {
    extra.value = sanitize({ ...extra.value, [key]: value })
    writeRoute()
  }

  function applyText() {
    pageRequest.value.filterText = draftText.value.trim()
    writeRoute()
  }

  function resetText() {
    draftText.value = ''
    applyText()
  }

  function setDimension(next: PurchaseDimension) {
    setExtra('groupBy', next === 'classification' ? GROUP_BY_CLASSIFICATION : '')
  }

  function selectSubtotal(id: string) {
    const current = filters.value[dimension.value]
    setExtra(dimension.value, current === id ? '' : id)
  }

  function clear() {
    draftText.value = ''
    pageRequest.value.filterText = ''
    extra.value = sanitize({ groupBy: extra.value.groupBy ?? '' })
    writeRoute()
  }

  function reset() {
    draftText.value = ''
    pageRequest.value.filterText = ''
    extra.value = {}
  }

  function toggleGroup(id: string) {
    expanded.value = expanded.value.includes(id)
      ? expanded.value.filter((groupId) => groupId !== id)
      : [...expanded.value, id]
  }

  function toggleAllGroups() {
    expanded.value = expanded.value.length === 0 ? groups.value.map((group) => group.id) : []
  }

  return {
    draftText,
    expanded,
    dimension,
    filters,
    filtered,
    costCenterOptions,
    classificationOptions,
    visible,
    groups,
    subtotals,
    sum,
    groupsToggle,
    setCostCenter: (value: string) => setExtra('costCenter', value),
    setClassification: (value: string) => setExtra('classification', value),
    setDimension,
    selectSubtotal,
    applyText,
    resetText,
    clear,
    reset,
    toggleGroup,
    toggleAllGroups,
  }
}
