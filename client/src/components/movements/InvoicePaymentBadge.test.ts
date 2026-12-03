import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import InvoicePaymentBadge from '@/components/movements/InvoicePaymentBadge.vue'
import i18n from '@/locales'

describe('InvoicePaymentBadge', () => {
  it('marks the movement as an invoice payment with the outline badge', () => {
    const wrapper = mount(InvoicePaymentBadge, { global: { plugins: [i18n] } })

    expect(wrapper.text()).toBe('fatura')
    expect(wrapper.classes()).toContain('font-mono')
  })
})
