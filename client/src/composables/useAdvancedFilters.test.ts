import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useAdvancedFilters } from '@/composables/useAdvancedFilters'
import type { ExtraQuery } from '@/utils/listQuery'

vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

function createFilters() {
  const filters = ref<ExtraQuery>({ wallet: 'w-1', from: '2026-01-01', origin: 'TRANSFER' })
  const count = vi.fn<(values: ExtraQuery) => number>().mockReturnValue(3)
  const search = vi.fn<() => void>()
  const clear = vi.fn<() => void>()
  const advanced = useAdvancedFilters({
    filters,
    advancedKeys: ['from', 'origin'],
    chipKeys: { date: ['from'] },
    count,
    search,
    clear,
  })
  return { filters, count, search, clear, advanced }
}

describe('useAdvancedFilters', () => {
  it('replaces only the advanced filters with the draft', () => {
    const { filters, count, search, advanced } = createFilters()

    expect(advanced.countAdvanced({ from: '2026-02-01' })).toBe(3)
    advanced.applyAdvanced({ from: '2026-02-01' })

    expect(count).toHaveBeenCalledWith({ wallet: 'w-1', from: '2026-02-01' })
    expect(filters.value).toEqual({ wallet: 'w-1', from: '2026-02-01' })
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('removes the keys of a chip', () => {
    const { filters, search, advanced } = createFilters()

    advanced.removeAdvanced('date')

    expect(filters.value).toEqual({ wallet: 'w-1', origin: 'TRANSFER' })
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('clears what the screen says and searches again', () => {
    const { clear, search, advanced } = createFilters()

    advanced.clearAll()

    expect(clear).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledTimes(1)
  })
})
