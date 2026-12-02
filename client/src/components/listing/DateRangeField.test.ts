import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DateRangeField from '@/components/listing/DateRangeField.vue'
import i18n from '@/locales'

function render(props: Record<string, unknown> = {}) {
  return mount(DateRangeField, {
    props: { label: 'Data', from: '', until: '', ...props },
    attachTo: document.body,
    global: { plugins: [i18n] },
  })
}

describe('DateRangeField', () => {
  it('shows the From and To fields in one row with an "a" between them, under the label', () => {
    const wrapper = render({ from: '2026-11-01', until: '2026-11-30' })

    expect(wrapper.get('[role="group"]').text()).toContain('Data')
    const inputs = wrapper.findAll('input')
    expect(inputs.map((input) => input.attributes('aria-label'))).toEqual(['De', 'Até'])
    expect(inputs.map((input) => (input.element as HTMLInputElement).value)).toEqual([
      '01/11/2026',
      '30/11/2026',
    ])
    expect(wrapper.text()).toContain('a')
    expect(wrapper.get('[role="group"]').attributes('aria-labelledby')).toBeTruthy()
  })

  it('emits each end on its own as an ISO date', async () => {
    const wrapper = render()

    await wrapper.findAll('input')[0]!.setValue('01112026')
    await wrapper.findAll('input')[0]!.trigger('blur')
    await wrapper.findAll('input')[1]!.setValue('30112026')
    await wrapper.findAll('input')[1]!.trigger('blur')
    await flushPromises()

    expect(wrapper.emitted('update:from')).toEqual([['2026-11-01']])
    expect(wrapper.emitted('update:until')).toEqual([['2026-11-30']])
  })

  it('says a date is invalid and does not emit it', async () => {
    const wrapper = render()

    await wrapper.findAll('input')[0]!.setValue('31022026')
    await wrapper.findAll('input')[0]!.trigger('blur')
    await flushPromises()

    expect(wrapper.text()).toContain('Data inválida.')
    expect(wrapper.emitted('update:from')).toBeUndefined()
  })
})
