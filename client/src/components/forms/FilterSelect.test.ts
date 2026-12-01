import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import { Select } from '@/components/ui/select'
import i18n from '@/locales'

function render(modelValue: string) {
  return mount(FilterSelect, {
    props: {
      label: 'Tipo',
      noneLabel: 'Todos',
      options: [{ label: 'Receitas', value: 'INCOME' }],
      modelValue,
    },
    global: { plugins: [i18n] },
  })
}

describe('FilterSelect', () => {
  it('shows its label and treats an empty value as the none option', () => {
    const wrapper = render('')

    expect(wrapper.text()).toContain('Tipo')
    expect(wrapper.getComponent(Select).props('modelValue')).toBe('__none__')
  })

  it('marks the label with an asterisk only when required', () => {
    const plain = render('')
    const required = mount(FilterSelect, {
      props: { label: 'Tipo', options: [], modelValue: '', required: true },
      global: { plugins: [i18n] },
    })

    expect(plain.text()).not.toContain('*')
    expect(required.text()).toContain('*')
  })

  it('has no none option without a none label', () => {
    const wrapper = mount(FilterSelect, {
      props: { label: 'Carteira', options: [{ label: 'A', value: 'a' }], modelValue: 'a' },
      global: { plugins: [i18n] },
    })

    expect(wrapper.getComponent(Select).props('modelValue')).toBe('a')
  })

  it('passes a chosen value through', () => {
    expect(render('INCOME').getComponent(Select).props('modelValue')).toBe('INCOME')
  })

  it('emits a value when one is chosen and an empty one for the none option', () => {
    const wrapper = render('')

    wrapper.getComponent(Select).vm.$emit('update:modelValue', 'INCOME')
    wrapper.getComponent(Select).vm.$emit('update:modelValue', '__none__')

    expect(wrapper.emitted('update:modelValue')).toEqual([['INCOME'], ['']])
  })
})

describe('FilterSelect with a long label', () => {
  it('truncates the value inside a trigger that stays within its column', () => {
    const trigger = render('INCOME').find('[data-slot="select-trigger"]')

    expect(trigger.classes()).toEqual(expect.arrayContaining(['w-full', 'min-w-0']))
    expect(trigger.classes()).toContain('*:data-[slot=select-value]:truncate')
    expect(trigger.classes()).toContain('*:data-[slot=select-value]:min-w-0')
  })
})
