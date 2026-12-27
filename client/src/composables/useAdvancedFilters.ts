import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ExtraQuery } from '@/utils/listQuery'
import type { RangeWords } from '@/utils/filterRanges'

interface AdvancedFiltersOptions<C> {
  filters: Ref<ExtraQuery>
  advancedKeys: readonly string[]
  chipKeys: Record<string, readonly string[]>
  count: (values: ExtraQuery) => C
  clear: () => void
  search: () => unknown
}

export function withoutKeys(values: ExtraQuery, keys: readonly string[]): ExtraQuery {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)))
}

export function useAdvancedFilters<C>(options: AdvancedFiltersOptions<C>) {
  const { t } = useI18n()
  const { filters, advancedKeys } = options

  const rangeWords = computed<RangeWords>(() => ({
    between: t('advanced-filters.range.between'),
    startingAt: t('advanced-filters.range.starting-at'),
    upTo: t('advanced-filters.range.up-to'),
  }))

  function withDraft(draft: ExtraQuery) {
    return { ...withoutKeys(filters.value, advancedKeys), ...draft }
  }

  function applyAdvanced(draft: ExtraQuery) {
    filters.value = withDraft(draft)
    return options.search()
  }

  function countAdvanced(draft: ExtraQuery) {
    return options.count(withDraft(draft))
  }

  function removeAdvanced(key: string) {
    filters.value = withoutKeys(filters.value, options.chipKeys[key]!)
    return options.search()
  }

  function clearAll() {
    options.clear()
    return options.search()
  }

  return { rangeWords, applyAdvanced, countAdvanced, removeAdvanced, clearAll }
}
