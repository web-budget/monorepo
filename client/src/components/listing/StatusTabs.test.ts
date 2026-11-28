import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StatusTabs from '@/components/listing/StatusTabs.vue'
import { createTestPlugins } from '@/test/mounting'

const options = [
  { label: 'search-control.active', value: 'ACTIVE' },
  { label: 'search-control.all', value: 'ALL' },
]

function render(counts?: Record<string, number | null>, status = 'ACTIVE') {
  const { plugins } = createTestPlugins()
  return mount(StatusTabs, { props: { status, options, counts }, global: { plugins } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('StatusTabs', () => {
  it('marks the current status and counts the tabs that have a count', () => {
    const wrapper = render({ ACTIVE: 4, ALL: null })

    const tabs = wrapper.findAll('button')
    expect(tabs.map((tab) => tab.attributes('aria-pressed'))).toEqual(['true', 'false'])
    expect(tabs[0]!.find('[data-slot="status-count"]').text()).toBe('4')
    expect(tabs[1]!.find('[data-slot="status-count"]').exists()).toBe(false)
  })

  it('shows no count without counts and emits the chosen status', async () => {
    const wrapper = render()

    await wrapper.findAll('button')[1]!.trigger('click')

    expect(wrapper.find('[data-slot="status-count"]').exists()).toBe(false)
    expect(wrapper.emitted('select')).toEqual([['ALL']])
  })

  it('scrolls the group sideways inside its own container on small screens', () => {
    const group = render().get('[role="group"]')

    expect(group.classes()).toEqual(
      expect.arrayContaining([
        'max-md:w-full',
        'max-md:max-w-full',
        'max-md:min-w-0',
        'max-md:overflow-x-auto',
        'max-md:[scrollbar-width:none]',
        'max-md:[&::-webkit-scrollbar]:hidden',
      ]),
    )
  })

  it('keeps every tab on one line without letting it shrink', () => {
    const tabs = render().findAll('button')

    for (const tab of tabs) {
      expect(tab.classes()).toEqual(
        expect.arrayContaining(['whitespace-nowrap', 'max-md:shrink-0']),
      )
    }
  })

  it('brings the chosen tab into the visible area on mount', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView')

    const wrapper = render(undefined, 'ALL')

    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
    expect(scrollIntoView.mock.contexts[0]).toBe(wrapper.findAll('button')[1]!.element)
  })

  it('does not scroll when no tab is chosen', () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView')

    render(undefined, 'MISSING')

    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
