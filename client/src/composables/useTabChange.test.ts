import { describe, expect, it } from 'vitest'
import { useTabChange } from './useTabChange'

function setup() {
  const state = { tab: 'ACTIVE', text: '' }
  const listed = useTabChange(
    () => state.tab,
    () => [state.text],
  )
  return { state, listed }
}

describe('useTabChange', () => {
  it('sees no change before anything was listed', () => {
    const { state, listed } = setup()
    state.tab = 'ALL'
    state.text = 'abc'

    expect(listed.narrowingChanged()).toBe(false)
    expect(listed.onlyTabChanged()).toBe(false)
  })

  it.each([
    ['nothing changed', 'ACTIVE', '', false, false],
    ['only the tab changed', 'ALL', '', false, true],
    ['only the narrowing changed', 'ACTIVE', 'abc', true, false],
    ['both changed', 'ALL', 'abc', true, false],
  ])('compares with what was listed when %s', (_, tab, text, narrowing, onlyTab) => {
    const { state, listed } = setup()
    listed.markListed()
    listed.markCounted()

    state.tab = tab
    state.text = text

    expect(listed.narrowingChanged()).toBe(narrowing)
    expect(listed.onlyTabChanged()).toBe(onlyTab)
  })
})
