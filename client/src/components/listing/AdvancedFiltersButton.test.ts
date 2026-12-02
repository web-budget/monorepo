import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AdvancedFiltersButton from '@/components/listing/AdvancedFiltersButton.vue'
import i18n from '@/locales'
import { useCompactViewport } from '@/test/crud'

function render(count = 0) {
  return mount(AdvancedFiltersButton, { props: { count }, global: { plugins: [i18n] } })
}

describe('AdvancedFiltersButton', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  it('is a 40px outline button with the icon and the text on a desktop', () => {
    const wrapper = render()

    const button = wrapper.get('button')
    expect(button.text()).toBe('Filtros avançados')
    expect(button.classes()).toContain('h-10')
    expect(button.find('svg').exists()).toBe(true)
    expect(button.attributes('aria-haspopup')).toBe('dialog')
    expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
  })

  it('names itself after the applied filters on a desktop too', () => {
    expect(render().get('button').attributes('aria-label')).toBe('Filtros avançados')
    expect(render(2).get('button').attributes('aria-label')).toBe('Filtros avançados (2 aplicados)')
  })

  it('shows the number of applied filters in a badge', () => {
    const wrapper = render(2)

    expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('2')
    expect(wrapper.get('button').text()).toBe('Filtros avançados 2')
  })

  it('asks to open when clicked', async () => {
    const wrapper = render()

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('open')).toHaveLength(1)
  })

  it('is a square 40px button with only the icon on a phone, named after the applied filters', () => {
    useCompactViewport(true)

    const wrapper = render()

    const button = wrapper.get('button')
    expect(button.classes()).toEqual(expect.arrayContaining(['size-10', 'relative']))
    expect(button.text()).toBe('')
    expect(button.attributes('aria-label')).toBe('Filtros avançados')
    expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
  })

  it('puts the badge on the corner and counts it in the name on a phone', async () => {
    useCompactViewport(true)

    const wrapper = render(1)

    expect(wrapper.get('button').attributes('aria-label')).toBe('Filtros avançados (1 aplicado)')
    expect(wrapper.get('[data-slot="advanced-filters-count"]').classes()).toContain('absolute')
    await wrapper.setProps({ count: 2 })
    expect(wrapper.get('button').attributes('aria-label')).toBe('Filtros avançados (2 aplicados)')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
  })
})
