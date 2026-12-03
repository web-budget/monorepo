import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'

describe('ListStateCompact', () => {
  it('shows only the message, centered and without an icon', () => {
    const wrapper = mount(ListStateCompact, {
      props: { message: 'Nenhum cofrinho nesta carteira' },
    })

    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['py-8', 'text-center']))
    expect(wrapper.text()).toBe('Nenhum cofrinho nesta carteira')
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('keeps the message balanced at a reading width', () => {
    const wrapper = mount(ListStateCompact, { props: { message: 'Nada vence' } })

    expect(wrapper.find('p').classes()).toEqual(
      expect.arrayContaining(['text-muted-foreground', 'text-sm', 'max-w-md', 'text-balance']),
    )
  })

  it('renders the action given by the slot under the message', () => {
    const wrapper = mount(ListStateCompact, {
      props: { message: 'Nada vence' },
      slots: { default: '<button type="button">Criar</button>' },
    })

    expect(wrapper.find('button').text()).toBe('Criar')
  })
})
