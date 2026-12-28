import { Wallet } from 'lucide-vue-next'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, type Ref } from 'vue'
import SideMenu from '@/components/layout/SideMenu.vue'
import type { MenuGroup } from '@/components/layout/menu'
import { useSidebar } from '@/components/ui/sidebar'
import { createTestPlugins, mountInSidebar } from '@/test/mounting'

const items: MenuGroup[] = [
  {
    label: 'menu.registration',
    items: [
      { label: 'wallet.menu', icon: Wallet, to: '/registration/wallets' },
      { label: 'card.menu', to: '/registration/cards' },
      { label: 'users.menu' },
      { label: 'classification.menu', to: '/registration/classifications', visible: false },
    ],
  },
  { label: 'menu.financial', items: [{ label: 'period-closing.menu' }] },
  {
    label: 'menu.dashboards',
    items: [
      { label: 'financial-period.menu', to: '/financial/periods', exact: true },
      { label: 'statement.menu', to: '/financial/statement' },
    ],
  },
]

async function render(path: string) {
  const { router, plugins } = createTestPlugins({
    routes: [{ path: '/registration/:rest(.*)*', component: { render: () => null } }],
  })
  await router.push(path)
  await router.isReady()
  return mountInSidebar(SideMenu, { items }, plugins)
}

describe('SideMenu', () => {
  it('renders each group under its translated label', async () => {
    const wrapper = await render('/')

    const labels = wrapper.findAll('[data-slot="sidebar-group-label"]').map((label) => label.text())
    expect(labels).toEqual(['Cadastros', 'Financeiro', 'Dashboards'])
  })

  it('replaces the section label by the labels of the groups the items open', () => {
    const { plugins } = createTestPlugins()
    const wrapper = mountInSidebar(
      SideMenu,
      {
        items: [
          {
            label: 'menu.financial',
            items: [
              {
                label: 'movement.menu',
                to: '/financial/movements',
                group: 'menu.financial-entries',
              },
              { label: 'recurrent-movement.menu', to: '/financial/recurring-movements' },
              { label: 'balance.menu', to: '/financial/balances', group: 'menu.financial-wallets' },
            ],
          },
        ],
      },
      plugins,
    )

    const labels = wrapper.findAll('[data-slot="sidebar-group-label"]').map((label) => label.text())
    expect(labels).toEqual(['Lançamentos', 'Carteiras'])
    expect(
      wrapper.findAll('[data-slot="sidebar-group"]').map((group) => group.findAll('a').length),
    ).toEqual([2, 1])
  })

  it('keeps the icon of an item without a destination, disabled', () => {
    const { plugins } = createTestPlugins()
    const wrapper = mountInSidebar(
      SideMenu,
      { items: [{ label: 'menu.registration', items: [{ label: 'wallet.menu', icon: Wallet }] }] },
      plugins,
    )

    const button = wrapper.get('button[disabled]')
    expect(button.text()).toBe('Carteiras')
    expect(button.find('svg').exists()).toBe(true)
  })

  it('drops the section label of a section without groups when asked to', () => {
    const { plugins } = createTestPlugins()
    const wrapper = mountInSidebar(SideMenu, { items, hideSectionLabel: true }, plugins)

    expect(wrapper.findAll('[data-slot="sidebar-group-label"]')).toHaveLength(0)
    expect(wrapper.findAll('[data-slot="sidebar-group"]')).toHaveLength(3)
  })

  it('renders an item with a destination as a link', async () => {
    const wrapper = await render('/')

    const link = wrapper.find('a[href="/registration/wallets"]')
    expect(link.text()).toBe('Carteiras')
    expect(link.find('svg').exists()).toBe(true)
  })

  it('renders an item without an icon', async () => {
    const wrapper = await render('/')

    expect(wrapper.find('a[href="/registration/cards"]').find('svg').exists()).toBe(false)
  })

  it('marks the item of the current route as active', async () => {
    const wrapper = await render('/registration/wallets')

    expect(wrapper.find('[data-active="true"]').text()).toBe('Carteiras')
    expect(wrapper.findAll('[data-active="true"]')).toHaveLength(1)
  })

  it('highlights the label of the current item with the marker', async () => {
    const wrapper = await render('/registration/wallets')

    expect(wrapper.find('a[href="/registration/wallets"] span').classes()).toContain('marker')
    expect(wrapper.find('a[href="/registration/cards"] span').classes()).not.toContain('marker')
  })

  it('renders an item without a destination as disabled', async () => {
    const wrapper = await render('/')

    const disabled = wrapper.findAll('button[disabled]')
    expect(disabled.map((button) => button.text())).toEqual(['Usuários', 'Fechamento'])
    expect(disabled[0]!.attributes('title')).toBe('Em breve')
    expect(wrapper.findAll('[data-active="true"]')).toHaveLength(0)
  })

  it('marks an exact item only on its own path, not on the paths below it', async () => {
    const overview = await render('/financial/periods')
    const below = await render('/financial/statement')

    expect(overview.findAll('[data-active="true"]').map((button) => button.text())).toEqual([
      'Períodos',
    ])
    expect(below.findAll('[data-active="true"]').map((button) => button.text())).toEqual([
      'Extrato',
    ])
  })

  it('hides an item that is not visible', async () => {
    const wrapper = await render('/')

    expect(wrapper.text()).not.toContain('Classificações')
  })

  it('closes the mobile menu when an item is clicked', async () => {
    let openMobile!: Ref<boolean>
    const OpenMenu = defineComponent({
      setup() {
        const sidebar = useSidebar()
        openMobile = sidebar.openMobile
        sidebar.setOpenMobile(true)
        return () => h(SideMenu, { items })
      },
    })
    const { plugins } = createTestPlugins()
    const wrapper = mountInSidebar(OpenMenu, {}, plugins)

    await wrapper.find('a[href="/registration/wallets"]').trigger('click')

    expect(openMobile.value).toBe(false)
  })
})
