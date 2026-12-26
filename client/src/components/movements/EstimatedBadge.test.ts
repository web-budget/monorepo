import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
import i18n from '@/locales'

describe('EstimatedBadge', () => {
  it('marks the value as estimated with the outline badge', () => {
    const wrapper = mount(EstimatedBadge, { global: { plugins: [i18n] } })

    expect(wrapper.text()).toBe('estimado')
    expect(wrapper.classes()).toContain('font-mono')
  })
})
