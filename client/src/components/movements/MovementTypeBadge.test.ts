import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MovementTypeBadge from '@/components/movements/MovementTypeBadge.vue'
import i18n from '@/locales'
import type { MovementType } from '@/types'

function render(type: MovementType) {
  return mount(MovementTypeBadge, { props: { type }, global: { plugins: [i18n] } })
}

describe('MovementTypeBadge', () => {
  it('shows an income as approved', () => {
    const wrapper = render('INCOME')

    expect(wrapper.text()).toBe('Receita')
    expect(wrapper.classes()).toContain('text-income')
  })

  it('shows an expense as neutral', () => {
    const wrapper = render('EXPENSE')

    expect(wrapper.text()).toBe('Despesa')
    expect(wrapper.classes()).toContain('bg-secondary')
  })
})
