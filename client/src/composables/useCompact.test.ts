import { describe, expect, it, vi } from 'vitest'
import { useCompact } from '@/composables/useCompact'

describe('useCompact', () => {
  it('follows the phone breakpoint', () => {
    const matchMedia = vi.spyOn(window, 'matchMedia')

    expect(useCompact().value).toBe(false)
    expect(matchMedia).toHaveBeenCalledWith('(max-width: 767px)')
  })
})
