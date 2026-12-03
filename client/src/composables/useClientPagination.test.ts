import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { MINIMUM_PAGE_SIZE } from '@/components/listing/itemsTable'
import { useClientPagination } from '@/composables/useClientPagination'

function numbers(count: number) {
  return Array.from({ length: count }, (_, index) => index + 1)
}

describe('useClientPagination', () => {
  it('shows the first page of the minimum size by default', () => {
    const pagination = useClientPagination(numbers(40))

    expect(pagination.pageItems.value).toEqual(numbers(MINIMUM_PAGE_SIZE))
    expect(pagination.currentPage.value).toBe(0)
    expect(pagination.pageSize.value).toBe(MINIMUM_PAGE_SIZE)
  })

  it('slices the page asked for, with a size of its own', () => {
    const pagination = useClientPagination(numbers(10), 3)

    pagination.change({ currentPage: 3, pageSize: 3 })

    expect(pagination.pageItems.value).toEqual([10])
  })

  it('goes back to the first page when the size changes the page', () => {
    const pagination = useClientPagination(numbers(100))

    pagination.change({ currentPage: 2, pageSize: 25 })
    pagination.change({ currentPage: 0, pageSize: 50 })

    expect(pagination.pageItems.value).toEqual(numbers(50))
    expect(pagination.pageSize.value).toBe(50)
  })

  it('stays on the last page that still exists when the list shrinks', () => {
    const list = ref(numbers(31))
    const pagination = useClientPagination(list)
    pagination.change({ currentPage: 2, pageSize: 15 })

    list.value = numbers(20)

    expect(pagination.currentPage.value).toBe(1)
    expect(pagination.pageItems.value).toEqual([16, 17, 18, 19, 20])
  })

  it('shows an empty first page for an empty list', () => {
    const pagination = useClientPagination(() => [] as number[])

    expect(pagination.pageItems.value).toEqual([])
    expect(pagination.currentPage.value).toBe(0)
  })

  it('returns to the first page on reset', () => {
    const pagination = useClientPagination(numbers(40))
    pagination.change({ currentPage: 2, pageSize: 15 })

    pagination.reset()

    expect(pagination.currentPage.value).toBe(0)
  })
})
