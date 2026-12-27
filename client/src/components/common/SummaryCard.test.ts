import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SummaryCard from '@/components/common/SummaryCard.vue'
import { createTestPlugins } from '@/test/mounting'

function render(
  props: Record<string, unknown>,
  slots: Record<string, string> = {},
  attrs: Record<string, unknown> = {},
) {
  return mount(SummaryCard, {
    props: { label: 'Recebido', ...props },
    attrs,
    slots,
    global: { plugins: createTestPlugins().plugins },
  })
}

describe('SummaryCard', () => {
  it('shows the label, the amount as currency and the note', () => {
    const wrapper = render({ value: 1234.5, note: 'Receitas pagas' })

    expect(wrapper.get('[data-slot="summary-label"]').text()).toBe('Recebido')
    expect(wrapper.get('[data-slot="summary-value"]').text()).toContain('1.234,50')
    expect(wrapper.get('[data-slot="summary-note"]').text()).toBe('Receitas pagas')
  })

  it('paints the amount with the tone', () => {
    const wrapper = render({ value: 10, tone: 'income' })

    expect(wrapper.get('[data-slot="currency"]').attributes('data-direction')).toBe('income')
  })

  it('signs only a negative amount when asked to', () => {
    const negative = render({ value: -5, signed: true, glued: true })
    const positive = render({ value: 5, signed: true, glued: true })

    expect(negative.get('[data-slot="summary-value"]').text()).toMatch(/^−R\$/)
    expect(positive.get('[data-slot="summary-value"]').text()).not.toContain('−')
  })

  it('shows nothing for a missing amount unless it is zero-if-null', () => {
    const missing = render({ value: null })
    const zero = render({ value: null, zeroIfNull: true })

    expect(missing.find('[data-slot="currency"]').exists()).toBe(false)
    expect(zero.get('[data-slot="summary-value"]').text()).toContain('0,00')
  })

  it('shows a value that is not money through the value slot', () => {
    const wrapper = render({}, { value: '27' })

    expect(wrapper.get('[data-slot="summary-value"]').text()).toBe('27')
    expect(wrapper.find('[data-slot="currency"]').exists()).toBe(false)
  })

  it('shows rich content through the note slot', () => {
    const wrapper = render({ value: 1 }, { note: '<b>2 vencidos</b>' })

    expect(wrapper.get('[data-slot="summary-note"] b').text()).toBe('2 vencidos')
  })

  it('shrinks the value only when the card is too narrow for it', () => {
    const wrapper = render({ label: 'Saldo', value: 10 })

    expect(wrapper.classes()).toContain('@container')
    expect(wrapper.find('[data-slot="summary-value"]').classes()).toContain(
      'md:@max-[10rem]:text-base',
    )
  })

  it('keeps the note line even when it is empty', () => {
    const wrapper = render({ value: 1 })

    expect(wrapper.get('[data-slot="summary-note"]').text()).toBe('')
    expect(wrapper.get('[data-slot="summary-note"]').classes()).toContain('min-h-5')
  })

  it('lays out the value at text-xl and, below 768px, one card per row at text-lg', () => {
    const wrapper = render({ value: 1 })
    const value = wrapper.get('[data-slot="summary-value"]').classes()

    expect(value).toEqual(
      expect.arrayContaining(['text-xl', 'max-md:text-lg', 'max-md:text-right']),
    )
    expect(value).not.toContain('md:text-2xl')
  })

  it('centers the label on the phone only when there is no note', () => {
    const without = render({ value: 1 })
    const withText = render({ value: 1, note: 'Receitas pagas' })
    const withSlot = render({ value: 1 }, { note: 'Nada vencido' })
    const label = (wrapper: ReturnType<typeof render>) =>
      wrapper.get('[data-slot="summary-label"]').classes()

    expect(label(without)).toContain('max-md:row-span-2')
    expect(label(withText)).not.toContain('max-md:row-span-2')
    expect(label(withSlot)).not.toContain('max-md:row-span-2')
  })

  it('passes attributes and classes to the card', () => {
    const wrapper = render({ value: 1, class: 'extra' }, {}, { 'data-slot': 'balance' })

    expect(wrapper.attributes('data-slot')).toBe('balance')
    expect(wrapper.classes()).toContain('extra')
  })
})
