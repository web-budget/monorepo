import { mount } from '@vue/test-utils'
import { Coins } from 'lucide-vue-next'
import { describe, expect, it } from 'vitest'
import ModuleHome from '@/components/layout/ModuleHome.vue'
import {
  configurationSection,
  financialSection,
  registrationSection,
  type ModuleSectionDefinition,
} from '@/components/layout/sections'
import { createTestPlugins } from '@/test/mounting'

function render(
  section: ModuleSectionDefinition,
  counts: Record<string, number | string | null> = {},
) {
  const { plugins } = createTestPlugins()
  return mount(ModuleHome, {
    props: { section, description: 'module-home.description.configuration', counts },
    global: { plugins },
  })
}

describe('ModuleHome', () => {
  it('keeps the count beside the name, so the description takes the whole width', () => {
    const wrapper = render(configurationSection, {
      '/configuration/users': 'Conta corrente, Banco Alfa',
    })

    const title = wrapper.find('a[data-slot="module-card"] [data-slot="module-card-title"]')
    expect(title.find('[data-slot="module-card-count"]').text()).toBe('Conta corrente, Banco Alfa')
  })

  it('shows the module title and description', () => {
    const wrapper = render(configurationSection)

    expect(wrapper.find('[data-slot="page-title"]').text()).toBe('Configurações')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'Contas de usuários, parâmetros e e-mail.',
    )
  })

  it('links the card of each menu item that has a screen, with icon, name and phrase', () => {
    const wrapper = render(configurationSection)

    const link = wrapper.find('a[data-slot="module-card"]')
    expect(link.attributes('href')).toBe('/configuration/users')
    expect(link.text()).toContain('Usuários')
    expect(link.text()).toContain('Contas, áreas de acesso e aprovações.')
    expect(link.find('svg').exists()).toBe(true)
  })

  it('shows the count of the card in a mono span', () => {
    const wrapper = render(configurationSection, { '/configuration/users': 6 })

    const count = wrapper.find('[data-slot="module-card-count"]')
    expect(count.text()).toBe('6')
    expect(count.classes()).toContain('font-mono')
  })

  it('shows a text as the count', () => {
    const wrapper = render(configurationSection, { '/configuration/users': 'Maria' })

    expect(wrapper.find('[data-slot="module-card-count"]').text()).toBe('Maria')
  })

  it('shows what asks for attention next to the name, with the highlight', () => {
    const { plugins } = createTestPlugins()
    const wrapper = mount(ModuleHome, {
      props: {
        section: configurationSection,
        description: 'module-home.description.configuration',
        counts: {},
        attentions: { '/configuration/users': '2 pendentes' },
      },
      global: { plugins },
    })

    const badge = wrapper.find('[data-slot="module-card-attention"]')
    expect(badge.text()).toBe('2 pendentes')
    expect(badge.classes()).toContain('bg-highlight')
    expect(render(configurationSection).find('[data-slot="module-card-attention"]').exists()).toBe(
      false,
    )
  })

  it('shows a zero count', () => {
    const wrapper = render(configurationSection, { '/configuration/users': 0 })

    expect(wrapper.find('[data-slot="module-card-count"]').text()).toBe('0')
  })

  it.each([
    ['is not loaded yet', {}],
    ['failed', { '/configuration/users': null }],
  ])('shows the card without a count when the count %s', (_case, counts) => {
    const wrapper = render(configurationSection, counts)

    expect(wrapper.find('[data-slot="module-card-count"]').exists()).toBe(false)
    expect(wrapper.find('a[data-slot="module-card"]').text()).toContain('Usuários')
  })

  it('dims an item without a screen, makes it unclickable and tags it as coming soon', () => {
    const wrapper = render({
      ...configurationSection,
      items: [
        ...configurationSection.items,
        { label: 'balance.menu', icon: Coins, description: 'module-home.items.balance' },
      ],
    })

    const disabled = wrapper.find('div[data-slot="module-card"]')
    expect(disabled.attributes('aria-disabled')).toBe('true')
    expect(disabled.classes()).toContain('opacity-60')
    expect(disabled.text()).toContain('Em breve')
    expect(disabled.text()).toContain('Saldos')
    expect(disabled.text()).toContain('Quanto há em cada carteira, livre e guardado.')
    expect(wrapper.findAll('a[data-slot="module-card"]')).toHaveLength(3)
  })

  it('links every financial item, none of them as coming soon', () => {
    const wrapper = render(financialSection)

    expect(wrapper.findAll('a')).toHaveLength(9)
    const cards = wrapper.findAll('[aria-disabled="true"]')
    expect(cards).toHaveLength(0)
  })

  it('titles each group of the financial module with the cards of its items under it', () => {
    const wrapper = render(financialSection)

    const groups = wrapper.findAll('[data-slot="module-group"]')
    expect(groups.map((group) => group.find('[data-slot="module-group-title"]').text())).toEqual([
      'Lançamentos',
      'Carteiras',
      'Cartões',
      'Período',
    ])
    expect(
      groups.map((group) =>
        group.findAll('[data-slot="module-card"]').map((card) => card.attributes('href')),
      ),
    ).toEqual([
      ['/financial/movements', '/financial/recurring-movements', '/financial/imports'],
      ['/financial/balances', '/financial/statement', '/financial/transfers'],
      ['/financial/invoices'],
      ['/financial/periods', '/financial/closing'],
    ])
  })

  it('titles the groups of the registration module', () => {
    const wrapper = render(registrationSection)

    expect(
      wrapper.findAll('[data-slot="module-group-title"]').map((title) => title.text()),
    ).toEqual(['Dinheiro', 'Organização'])
  })

  it('draws a section without groups as a single block with no title', () => {
    const wrapper = render(configurationSection)

    expect(wrapper.findAll('[data-slot="module-group"]')).toHaveLength(1)
    expect(wrapper.find('[data-slot="module-group-title"]').exists()).toBe(false)
  })

  it('styles the group title like the label of the side menu', () => {
    const title = render(financialSection).find('[data-slot="module-group-title"]')

    expect(title.classes()).toEqual(
      expect.arrayContaining(['text-xs', 'font-medium', 'uppercase', 'text-muted-foreground']),
    )
    expect(title.classes()).toContain('tracking-[0.05em]')
  })

  it('lays the cards out on an auto-fill grid of at least 320px', () => {
    const wrapper = render(configurationSection)

    expect(wrapper.html()).toContain('grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))]')
  })
})
