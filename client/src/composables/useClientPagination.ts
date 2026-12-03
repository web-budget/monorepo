import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { MINIMUM_PAGE_SIZE, type ItemsTablePageEvent } from '@/components/listing/itemsTable'

export function useClientPagination<T>(
  items: MaybeRefOrGetter<T[]>,
  initialPageSize: number = MINIMUM_PAGE_SIZE,
) {
  const requestedPage = ref(0)
  const pageSize = ref(initialPageSize)

  const lastPage = computed(() =>
    Math.max(0, Math.ceil(toValue(items).length / pageSize.value) - 1),
  )
  const currentPage = computed(() => Math.min(requestedPage.value, lastPage.value))
  const pageItems = computed(() =>
    toValue(items).slice(
      currentPage.value * pageSize.value,
      (currentPage.value + 1) * pageSize.value,
    ),
  )

  function change(event: ItemsTablePageEvent) {
    requestedPage.value = event.currentPage
    pageSize.value = event.pageSize
  }

  function reset() {
    requestedPage.value = 0
  }

  return { pageItems, currentPage, pageSize, change, reset }
}
