import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { useListPage } from '@/composables/useListPage'
import type { ListQueryState } from '@/utils/listQuery'

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/list', query: {} }),
  useRouter: () => ({ replace: vi.fn<() => Promise<void>>() }),
}))

function createPage(options: Partial<Parameters<typeof useListPage<'ALL'>>[0]> = {}) {
  const pageRequest = ref<ListQueryState<'ALL'>>({
    filterText: '',
    status: 'ALL',
    current: 0,
    size: 25,
    sortField: 'name',
    direction: 'asc',
  })
  const fetch = vi.fn<() => Promise<void>>().mockResolvedValue()
  const page = useListPage<'ALL'>({
    pageRequest,
    pageResponse: ref({ totalElements: 0 }),
    loading: ref(false),
    initialStatus: 'ALL',
    statuses: ['ALL'],
    sortFields: ['name'],
    onExternalChange: () => undefined,
    fetch,
    ...options,
  })
  return { page, pageRequest, fetch }
}

describe('useListPage', () => {
  it('is empty after a load with nothing', async () => {
    const { page } = createPage()
    expect(page.busy.value).toBe(true)

    await page.load()

    expect(page.listState.value).toBe('empty')
  })

  it('does not fetch while it is told to skip', async () => {
    const alongside = vi.fn<() => Promise<void>>()
    const { page, fetch } = createPage({ skip: () => true })

    await page.load(undefined, alongside)

    expect(fetch).not.toHaveBeenCalled()
    expect(alongside).not.toHaveBeenCalled()
    expect(page.busy.value).toBe(false)
  })

  it('tells the list failed without waiting for what loads alongside', async () => {
    const { page, fetch } = createPage()
    fetch.mockRejectedValueOnce(new Error('offline'))

    void page.load(undefined, () => new Promise(() => {}))
    await flushPromises()

    expect(page.loadFailed.value).toBe(true)

    void page.load(undefined, () => new Promise(() => {}))
    await flushPromises()

    expect(page.loadFailed.value).toBe(false)
  })

  it.each([
    ['stays on the page', false, 3],
    ['goes back to the first page', true, 0],
  ])('%s when sorted', async (_, sortsFromFirstPage, current) => {
    const { page, pageRequest, fetch } = createPage({ sortsFromFirstPage })

    await page.onPageChange({ currentPage: 3, pageSize: 25 })
    await page.onTableSorted({ sortField: 'name', sortOrder: 'desc' })

    expect(pageRequest.value.current).toBe(current)
    expect(pageRequest.value.direction).toBe('desc')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
