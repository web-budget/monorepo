import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import PageStructure from '@/components/PageStructure.vue'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { useAuthStore } from '@/stores/auth'
import { mockMatchMedia } from '@/test/matchMedia'
import { createTestPlugins } from '@/test/mounting'
import type { Role } from '@/types'

const allRoles: Role[] = ['DASHBOARDS', 'FINANCIAL', 'REGISTRATION', 'ADMINISTRATION']

async function render(options: { path?: string; roles?: Role[] } = {}) {
  const { router, plugins } = createTestPlugins({
    initialState: {
      auth: { session: { name: 'Ana Souza', email: 'ana@example.com', roles: allRoles } },
    },
    routes: [
      {
        path: '/registration',
        meta: { breadcrumb: 'menu.registration' },
        component: { render: () => h('div', 'section page') },
      },
    ],
  })
  const roles = options.roles ?? allRoles
  vi.mocked(useAuthStore().hasRole).mockImplementation((role) => roles.includes(role))
  await router.push(options.path ?? '/')
  await router.isReady()
  return mount(PageStructure, {
    slots: { 'side-menu': () => h('p', 'side menu content') },
    attachTo: document.body,
    global: { plugins },
  })
}

function clearSidebarCookie() {
  document.cookie = 'sidebar_state=; path=/; max-age=0'
}

describe('PageStructure', () => {
  let media: ReturnType<typeof mockMatchMedia>

  beforeEach(() => {
    media = mockMatchMedia()
    clearSidebarCookie()
    document.body.replaceChildren()
  })

  afterEach(() => {
    media.restore()
    clearSidebarCookie()
  })

  it('renders the top bar and the routed page', async () => {
    const wrapper = await render()

    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.find('main').text()).toContain('root')
  })

  it('mounts the page again when the route moves to another record', async () => {
    let mounts = 0
    const Page = defineComponent({
      setup() {
        mounts++
        return () => h('div')
      },
    })
    const { router, plugins } = createTestPlugins({
      routes: [
        { path: '/things/create', component: Page },
        { path: '/things/:id/update', component: Page },
      ],
    })
    await router.push('/things/create')
    mount(PageStructure, { global: { plugins } })

    for (const path of ['/things/a/update', '/things/a/update?page=2', '/things/b/update']) {
      await router.push(path)
      await flushPromises()
    }
    expect(mounts).toBe(3)

    await router.push('/things/create')
    await flushPromises()
    expect(mounts).toBe(4)
  })

  it('renders the side menu slot inside the sidebar, under the brand and over the version', async () => {
    const wrapper = await render()

    const sidebar = wrapper.find('[data-slot="sidebar"]')
    expect(sidebar.text()).toContain('side menu content')
    expect(sidebar.find('a[href="/"]').text()).toBe('webBudget')
    expect(sidebar.find('[data-slot="sidebar-footer"]').text()).toBe('webBudget dev')
  })

  it('no longer has a page footer', async () => {
    const wrapper = await render()

    expect(wrapper.find('footer').exists()).toBe(false)
  })

  it('collapses the sidebar from the top bar toggle and remembers it in the next page structure', async () => {
    const first = await render()

    expect(first.find('[data-slot="sidebar"]').attributes('data-state')).toBe('expanded')

    await first.find('button[aria-label="Alternar menu lateral"]').trigger('click')

    expect(first.find('[data-slot="sidebar"]').attributes('data-state')).toBe('collapsed')

    const second = await render()

    expect(second.find('[data-slot="sidebar"]').attributes('data-state')).toBe('collapsed')
  })

  it('toggles the sidebar with Ctrl+B', async () => {
    const wrapper = await render()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true }))
    await flushPromises()

    expect(wrapper.find('[data-slot="sidebar"]').attributes('data-state')).toBe('collapsed')
  })

  it('puts the breadcrumb first in the content area, with nothing limiting the width', async () => {
    const wrapper = await render({ path: '/registration' })

    const content = wrapper.find('main > div')
    expect(content.element.firstElementChild?.getAttribute('aria-label')).toBe(
      'Trilha de navegação',
    )
    expect(content.element.children[1]?.textContent).toBe('section page')
    expect(wrapper.html()).not.toContain('max-w-[960px]')
    expect(wrapper.html()).not.toContain('mx-auto')
  })

  describe('on a phone', () => {
    beforeEach(() => {
      media.set('(max-width: 1023px)', true)
    })

    async function openMenu(wrapper: Awaited<ReturnType<typeof render>>) {
      await wrapper.find('button[aria-label="Alternar menu lateral"]').trigger('click')
      await flushPromises()
    }

    it('opens a sheet with every permitted section and its items, not the section slot', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      const sheet = document.body.querySelector('[data-mobile="true"]')!
      const sections = [...sheet.querySelectorAll('[data-slot="mobile-menu-section"]')]

      expect(sections.map((section) => section.firstElementChild?.textContent)).toEqual([
        'Dashboards',
        'Financeiro',
        'Cadastros',
        'Configurações',
      ])
      expect(sheet.querySelector('a[href="/registration/wallets"]')).not.toBeNull()
      expect(sheet.textContent).not.toContain('side menu content')
    })

    it('shows the group labels of each section under its name, and none for a section without groups', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      const sheet = document.body.querySelector('[data-mobile="true"]')!
      const labelsOf = (index: number) =>
        [
          ...sheet
            .querySelectorAll('[data-slot="mobile-menu-section"]')
            [index]!.querySelectorAll('[data-slot="sidebar-group-label"]'),
        ].map((label) => label.textContent)

      expect(labelsOf(0)).toEqual([])
      expect(labelsOf(1)).toEqual(['Lançamentos', 'Carteiras', 'Cartões', 'Período'])
      expect(labelsOf(2)).toEqual(['Dinheiro', 'Organização'])
      expect(labelsOf(3)).toEqual([])
    })

    it('lists only the sections the roles give access to', async () => {
      const wrapper = await render({ roles: ['FINANCIAL'] })
      await openMenu(wrapper)

      const sections = [
        ...document.body.querySelectorAll(
          '[data-mobile="true"] [data-slot="mobile-menu-section"] > div:first-child',
        ),
      ].map((title) => title.textContent)
      expect(sections).toEqual(['Financeiro'])
    })

    it('shows the user, the theme and the logout in the sheet footer', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      const footer = document.body.querySelector(
        '[data-mobile="true"] [data-slot="sidebar-footer"]',
      )!
      expect(footer.textContent).toContain('Ana Souza')
      expect(footer.textContent).toContain('ana@example.com')
      expect(footer.querySelectorAll('[role="radio"]')).toHaveLength(3)

      ;(footer.querySelector('button[aria-label="Sair"]') as HTMLElement).click()

      expect(useAuthStore().logout).toHaveBeenCalledTimes(1)
    })

    it('opens the account dialog from the sheet footer and closes the sheet', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      ;(
        document.body.querySelector(
          '[data-mobile="true"] button:has(svg.lucide-user-round)',
        ) as HTMLElement
      ).click()
      await flushPromises()

      expect(useAccountDialog().open.value).toBe(true)
      expect(useAccountDialog().tab.value).toBeNull()
      expect(document.body.querySelector('[data-mobile="true"]')).toBeNull()
      useAccountDialog().close()
    })

    it('closes the sheet with the close button', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      ;(document.body.querySelector('button[aria-label="Fechar menu"]') as HTMLElement).click()
      await flushPromises()

      expect(document.body.querySelector('[data-mobile="true"]')).toBeNull()
    })

    it('closes the sheet when the brand is clicked', async () => {
      const wrapper = await render()
      await openMenu(wrapper)

      ;(document.body.querySelector('[data-mobile="true"] a[href="/"]') as HTMLElement).click()
      await flushPromises()

      expect(document.body.querySelector('[data-mobile="true"]')).toBeNull()
    })
  })
})
