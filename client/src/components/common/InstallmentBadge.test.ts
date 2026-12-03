import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import InstallmentBadge from '@/components/common/InstallmentBadge.vue'

describe('InstallmentBadge', () => {
  it('writes the installment as n/m', () => {
    const wrapper = mount(InstallmentBadge, { props: { installment: 3, installments: 12 } })

    expect(wrapper.text()).toBe('3/12')
    expect(wrapper.classes()).toContain('font-mono')
  })

  it('puts what the caller gives before the numbers', () => {
    const wrapper = mount(InstallmentBadge, {
      props: { installment: 3, installments: 12 },
      slots: { default: '<i data-slot="icon" />' },
    })

    expect(wrapper.find('[data-slot="icon"]').exists()).toBe(true)
    expect(wrapper.text()).toBe('3/12')
  })
})
