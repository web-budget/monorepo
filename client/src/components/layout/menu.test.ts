import { describe, expect, it } from 'vitest'
import { groupItems } from '@/components/layout/menu'

describe('groupItems', () => {
  it('returns no group for no item', () => {
    expect(groupItems([])).toEqual([])
  })

  it('keeps the items without a group together under a null label', () => {
    expect(groupItems([{ label: 'a' }, { label: 'b' }])).toEqual([
      { label: null, items: [{ label: 'a' }, { label: 'b' }] },
    ])
  })

  it('opens a group at each item that names one', () => {
    expect(
      groupItems([{ label: 'a', group: 'first' }, { label: 'b' }, { label: 'c', group: 'second' }]),
    ).toEqual([
      {
        label: 'first',
        items: [{ label: 'a', group: 'first' }, { label: 'b' }],
      },
      { label: 'second', items: [{ label: 'c', group: 'second' }] },
    ])
  })

  it('keeps the leading items without a group apart from the first named group', () => {
    expect(groupItems([{ label: 'a' }, { label: 'b', group: 'named' }])).toEqual([
      { label: null, items: [{ label: 'a' }] },
      { label: 'named', items: [{ label: 'b', group: 'named' }] },
    ])
  })
})
