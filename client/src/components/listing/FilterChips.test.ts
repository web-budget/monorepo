import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FilterChips from '@/components/listing/FilterChips.vue'
import i18n from '@/locales'

const chips = [
  { key: 'value', label: 'Valor', value: 'R$ 100,00 a R$ 500,00' },
  { key: 'overdue', label: 'Só vencidos' },
]

function render(props: Record<string, unknown> = {}) {
  return mount(FilterChips, { props: { chips, ...props }, global: { plugins: [i18n] } })
}

describe('FilterChips', () => {
  it('shows one 28px tag per filter, with the label and the value in bold', () => {
    const wrapper = render()

    const tags = wrapper.findAll('[data-slot="filter-chip"]')
    expect(tags).toHaveLength(2)
    expect(tags[0]!.classes()).toEqual(expect.arrayContaining(['h-7', 'bg-accent']))
    expect(tags[0]!.text()).toBe('Valor: R$ 100,00 a R$ 500,00')
    expect(tags[0]!.find('b').text()).toBe('R$ 100,00 a R$ 500,00')
  })

  it('shows only the bold label for a filter without a value', () => {
    const wrapper = render()

    const tag = wrapper.findAll('[data-slot="filter-chip"]')[1]!
    expect(tag.text()).toBe('Só vencidos')
    expect(tag.find('b').text()).toBe('Só vencidos')
  })

  it('shows nothing without filters', () => {
    expect(render({ chips: [] }).find('[data-slot="filter-chip"]').exists()).toBe(false)
  })

  it('asks to edit when the text is clicked', async () => {
    const wrapper = render()

    await wrapper.findAll('[data-slot="filter-chip"]')[0]!.findAll('button')[0]!.trigger('click')

    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('remove')).toBeUndefined()
  })

  it('removes only its own filter with the X, which names the filter', async () => {
    const wrapper = render()

    const remove = wrapper.find('button[aria-label="Remover o filtro Valor"]')
    await remove.trigger('click')

    expect(wrapper.emitted('remove')).toEqual([['value']])
    expect(wrapper.emitted('edit')).toBeUndefined()
    expect(wrapper.find('button[aria-label="Remover o filtro Só vencidos"]').exists()).toBe(true)
  })
})
