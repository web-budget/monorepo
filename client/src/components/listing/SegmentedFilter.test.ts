import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SegmentedFilter from '@/components/listing/SegmentedFilter.vue'

const OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'INCOME', label: 'Receitas' },
  { value: 'EXPENSE', label: 'Despesas' },
]

function render(modelValue = '') {
  return mount(SegmentedFilter, { props: { label: 'Tipo', options: OPTIONS, modelValue } })
}

describe('SegmentedFilter', () => {
  it('labels the group and puts the options side by side', () => {
    const wrapper = render()

    const group = wrapper.get('[role="group"]')
    expect(wrapper.get(`#${group.attributes('aria-labelledby')}`).text()).toBe('Tipo')
    expect(group.findAll('button').map((button) => button.text())).toEqual([
      'Todos',
      'Receitas',
      'Despesas',
    ])
  })

  it('marks only the chosen option as pressed', () => {
    const wrapper = render('INCOME')

    expect(wrapper.findAll('button').map((button) => button.attributes('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ])
  })

  it('emits the value of the clicked option, the empty one included', async () => {
    const wrapper = render('INCOME')

    await wrapper.findAll('button')[2]!.trigger('click')
    await wrapper.findAll('button')[0]!.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([['EXPENSE'], ['']])
  })
})
