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

function mockLayout(selectedTab: { left: number; right: number }) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const box =
      this.getAttribute('aria-pressed') === 'true' ? selectedTab : { left: 100, right: 300 }
    return { ...box, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
  })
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
        'max-md:overflow-x-auto',
        'max-md:[scrollbar-width:none]',
      ]),
    )
  })

  it('is only as wide as its tabs on large screens, even inside a stretching column', () => {
    const group = render().get('[role="group"]')

    expect(group.classes()).toEqual(expect.arrayContaining(['w-fit', 'max-md:w-full']))
  })

  it('scrolls the group right when the chosen tab is cut off on the right at mount', () => {
    mockLayout({ left: 250, right: 350 })
    const scrollLeft = vi.spyOn(Element.prototype, 'scrollLeft', 'set')

    render(undefined, 'ALL')

    expect(scrollLeft).toHaveBeenCalledExactlyOnceWith(50)
  })

  it('scrolls the group left when the chosen tab is cut off on the left', async () => {
    mockLayout({ left: 40, right: 120 })
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(80)
    const scrollLeft = vi.spyOn(Element.prototype, 'scrollLeft', 'set')
    const wrapper = render(undefined, 'ACTIVE')
    scrollLeft.mockClear()

    await wrapper.setProps({ status: 'ALL' })

    expect(scrollLeft).toHaveBeenCalledExactlyOnceWith(20)
  })

  it('leaves the group alone when the chosen tab is already visible', () => {
    mockLayout({ left: 150, right: 250 })
    const scrollLeft = vi.spyOn(Element.prototype, 'scrollLeft', 'set')

    render(undefined, 'ALL')

    expect(scrollLeft).not.toHaveBeenCalled()
  })

  it('leaves the group alone when no tab is chosen', () => {
    mockLayout({ left: 250, right: 350 })
    const scrollLeft = vi.spyOn(Element.prototype, 'scrollLeft', 'set')

    render(undefined, 'MISSING')

    expect(scrollLeft).not.toHaveBeenCalled()
  })
})
