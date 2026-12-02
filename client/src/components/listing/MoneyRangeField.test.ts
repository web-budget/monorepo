import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MoneyRangeField from '@/components/listing/MoneyRangeField.vue'
import i18n from '@/locales'

function render(props: Record<string, unknown> = {}) {
  return mount(MoneyRangeField, {
    props: { label: 'Valor', minimum: '', maximum: '', ...props },
    global: { plugins: [i18n] },
  })
}

describe('MoneyRangeField', () => {
  it('has a Mínimo and a Máximo field named for screen readers, with R$ 0,00 as the hint', () => {
    const wrapper = render()

    expect(wrapper.get('[role="group"]').text()).toContain('Valor')
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.attributes('aria-label'))).toEqual(['Mínimo', 'Máximo'])
    expect(inputs.map((input) => input.attributes('placeholder'))).toEqual([
      'R$\u00a00,00',
      'R$\u00a00,00',
    ])
    expect(inputs.map((input) => (input.element as HTMLInputElement).value)).toEqual(['', ''])
    expect(wrapper.text()).toContain('a')
  })

  it('shows the amounts written in reais', () => {
    const wrapper = render({ minimum: '100', maximum: '1500.5' })

    expect(
      wrapper.findAll('input').map((input) => (input.element as HTMLInputElement).value),
    ).toEqual(['R$\u00a0100,00', 'R$\u00a01.500,50'])
  })

  it('reads the digits as cents and writes the amount back formatted', async () => {
    const wrapper = render()

    await wrapper.findAll('input')[0]!.setValue('10050')
    await wrapper.findAll('input')[1]!.setValue('200000')
    await flushPromises()

    expect(wrapper.emitted('update:minimum')).toEqual([['100.5']])
    expect(wrapper.emitted('update:maximum')).toEqual([['2000']])
    expect((wrapper.findAll('input')[0]!.element as HTMLInputElement).value).toBe('R$\u00a0100,50')
  })

  it('empties an end when the text has no digits left', async () => {
    const wrapper = render({ minimum: '100', maximum: '200' })

    await wrapper.findAll('input')[0]!.setValue('')
    await wrapper.findAll('input')[1]!.setValue('R$')
    await flushPromises()

    expect(wrapper.emitted('update:minimum')).toEqual([['']])
    expect(wrapper.emitted('update:maximum')).toEqual([['']])
  })
})
