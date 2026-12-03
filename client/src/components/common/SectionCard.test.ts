import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import SectionCard from '@/components/common/SectionCard.vue'

describe('SectionCard', () => {
  it('shows the title in an h2 and the body in the default slot', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Pendências' },
      slots: { default: () => h('p', 'Corpo do cartão') },
    })

    const title = wrapper.find('h2')
    expect(title.text()).toBe('Pendências')
    expect(title.classes()).toEqual(expect.arrayContaining(['text-base', 'font-semibold']))
    expect(wrapper.text()).toContain('Corpo do cartão')
  })

  it('keeps the header at 56px without a description', () => {
    const wrapper = mount(SectionCard, { props: { title: 'Pendências' } })

    const header = wrapper.get('[data-slot="section-card-header"]')
    expect(header.classes()).toEqual(
      expect.arrayContaining(['min-h-14', 'px-5', 'py-2.5', 'border-b']),
    )
    expect(header.classes()).not.toContain('py-3')
    expect(wrapper.find('p').exists()).toBe(false)
  })

  it('shows the description below the title with the taller header', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Faturas', description: 'Uma frase de apoio' },
    })

    const header = wrapper.get('[data-slot="section-card-header"]')
    expect(header.classes()).toContain('py-3')
    expect(header.classes()).not.toContain('py-2.5')
    const description = wrapper.get('p')
    expect(description.text()).toBe('Uma frase de apoio')
    expect(description.classes()).toEqual(
      expect.arrayContaining(['text-sm', 'text-muted-foreground']),
    )
  })

  it('replaces the text of the title with the title slot', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Contas' },
      slots: { title: () => h('span', { 'data-slot': 'count' }, 'Contas 3') },
    })

    expect(wrapper.get('h2').text()).toBe('Contas 3')
    expect(wrapper.find('[data-slot="count"]').exists()).toBe(true)
  })

  it('puts the actions slot in the header', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Cofrinhos' },
      slots: { actions: () => h('button', 'Criar') },
    })

    const actions = wrapper.get(
      '[data-slot="section-card-header"] [data-slot="section-card-actions"]',
    )
    expect(actions.text()).toBe('Criar')
    expect(actions.classes()).not.toContain('max-md:contents')
  })

  it('keeps the header while the body shows a skeleton', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Cofrinhos' },
      slots: { default: () => h('div', { 'data-slot': 'skeleton' }) },
    })

    expect(wrapper.get('[data-slot="section-card-header"] h2').text()).toBe('Cofrinhos')
    expect(wrapper.find('[data-slot="skeleton"]').exists()).toBe(true)
  })

  it('has no actions area without the actions slot', () => {
    const wrapper = mount(SectionCard, { props: { title: 'Pendências' } })

    expect(wrapper.find('[data-slot="section-card-actions"]').exists()).toBe(false)
  })

  it('lets the controls of the actions take their own line on the phone', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Orçamento', controls: true },
      slots: { actions: () => h('div', 'Seletor') },
    })

    expect(wrapper.get('[data-slot="section-card-actions"]').classes()).toContain('max-md:contents')
  })

  it('passes the attributes to the card, as the data-slot the tests look for', () => {
    const wrapper = mount(SectionCard, {
      props: { title: 'Próximos 30 dias' },
      attrs: { 'data-slot': 'upcoming', id: 'next' },
    })

    expect(wrapper.attributes('data-slot')).toBe('upcoming')
    expect(wrapper.attributes('id')).toBe('next')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['gap-0', 'overflow-hidden', 'py-0']))
    expect(wrapper.classes()).not.toContain('py-5')
  })
})
