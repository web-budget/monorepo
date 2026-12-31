import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NameLine from '@/components/listing/NameLine.vue'

const LINE_MINIMUM_WIDTH = 'md:has-[>[data-slot=truncated-text]+*]:min-w-56'

function render(slots: Record<string, string> = {}) {
  return mount(NameLine, { slots: { name: 'Luz', ...slots } })
}

function renderWithBoth() {
  return render({
    before: '<input type="checkbox" />',
    default: '<span data-slot="badge">Estimativa</span>',
  })
}

describe('NameLine', () => {
  it('holds the minimum width for the name and what follows it together', () => {
    const wrapper = renderWithBoth()
    const name = wrapper.get('[data-slot="truncated-text"]')

    expect(wrapper.classes()).toContain(LINE_MINIMUM_WIDTH)
    expect(name.classes()).toContain('md:min-w-0')
    expect(name.classes()).not.toContain('md:min-w-36')
    expect(name.text()).toBe('Luz')
  })

  it('leaves the minimum width on the name itself when nothing follows it', () => {
    const wrapper = render({ default: '<span v-if="false">Estimativa</span>' })

    expect(wrapper.element.lastElementChild?.getAttribute('data-slot')).toBe('truncated-text')
    expect(wrapper.get('[data-slot="truncated-text"]').classes()).toContain('md:last:min-w-36')
    expect(wrapper.classes()).not.toContain('md:min-w-56')
  })

  it('keeps what is around the name outside the truncated part, in order', () => {
    const children = [...renderWithBoth().element.children].map(
      (child) => child.getAttribute('data-slot') ?? child.tagName,
    )

    expect(children).toEqual(['INPUT', 'truncated-text', 'badge'])
  })
})
