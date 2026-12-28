import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import ItemsTableFooter from '@/components/listing/ItemsTableFooter.vue'
import ReconciliationHistory from '@/components/wallets/ReconciliationHistory.vue'
import { useCompactViewport } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'
import type { ReconciliationView } from '@/types'

const reconciliations: ReconciliationView[] = [
  {
    id: 'r-2',
    createdOn: '2026-11-20T09:30:00',
    informedBalance: 4812.34,
    walletBalance: 4799.94,
    difference: 12.4,
    reason: 'Rendimento do mês',
    entryId: 'e-2',
  },
  {
    id: 'r-1',
    createdOn: '2026-11-10T18:05:00',
    informedBalance: -20,
    walletBalance: 15,
    difference: -35,
    reason: 'Tarifa que não estava lançada',
    entryId: 'e-1',
  },
]

function statementPlugins() {
  return createTestPlugins({
    routes: [
      {
        path: '/statement/:wallet/:id/detail',
        name: 'statement.detail',
        component: { render: () => h('div') },
      },
    ],
  })
}

function render(
  props: Partial<InstanceType<typeof ReconciliationHistory>['$props']> = {},
  plugins = statementPlugins().plugins,
) {
  return mount(ReconciliationHistory, {
    props: {
      walletId: 'w-1',
      reconciliations,
      total: reconciliations.length,
      currentPage: 0,
      pageSize: 25,
      selectedId: '',
      loading: false,
      failed: false,
      canReconcile: true,
      ...props,
    },
    attachTo: document.body,
    global: { plugins },
  })
}

describe('ReconciliationHistory', () => {
  beforeEach(() => {
    document.body.replaceChildren()
    useCompactViewport(false)
  })

  it('titles the card and lists the reconciliations in a table, without a subtitle', () => {
    const wrapper = render()

    expect(wrapper.find('[data-slot="section-card-header"] h2').text()).toBe('Conciliações')
    expect(wrapper.findAll('p')).toHaveLength(0)
    expect(wrapper.findAll('th').map((header) => header.text())).toEqual([
      'Data e hora',
      'Saldo informado',
      'Saldo da carteira',
      'Diferença',
      'Motivo',
      'Ajuste',
    ])
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.findAll('td').map((cell) => cell.text())).toEqual([
      '20/11/2026 09:30',
      '4.812,34',
      '4.799,94',
      '12,40',
      'Rendimento do mês',
      '',
    ])
  })

  it('signs only what is negative and colors the difference by its direction', () => {
    const wrapper = render()

    const [credit, debit] = wrapper.findAll('tbody tr')
    expect(
      credit!.findAll('td')[3]!.find('[data-slot="currency"]').attributes('data-direction'),
    ).toBe('income')
    expect(credit!.text()).not.toMatch(/[+−]/)
    expect(debit!.findAll('td').map((cell) => cell.text())).toContain('−20,00')
    expect(debit!.findAll('td')[2]!.text()).toBe('15,00')
    expect(debit!.findAll('td')[3]!.text()).toBe('−35,00')
    expect(
      debit!.findAll('td')[3]!.find('[data-slot="currency"]').attributes('data-direction'),
    ).toBe('expense')
  })

  it('links each row to its adjustment in the statement', () => {
    const wrapper = render()

    const link = wrapper.find('tbody tr a')
    expect(link.attributes('href')).toBe('/statement/w-1/e-2/detail')
    expect(link.attributes('aria-label')).toBe('Abrir o ajuste no extrato')
  })

  it('opens the adjustment by clicking the row, but only once by clicking the link', async () => {
    const { plugins, router } = createTestPlugins({
      routes: [
        {
          path: '/statement/:wallet/:id/detail',
          name: 'statement.detail',
          component: { render: () => h('div') },
        },
      ],
    })
    const push = vi.spyOn(router, 'push')
    const wrapper = mount(ReconciliationHistory, {
      props: {
        walletId: 'w-1',
        reconciliations,
        total: 2,
        currentPage: 0,
        pageSize: 15,
        selectedId: '',
        loading: false,
        failed: false,
        canReconcile: true,
      },
      attachTo: document.body,
      global: { plugins },
    })

    await wrapper.findAll('tbody tr')[1]!.trigger('click')
    expect(push).toHaveBeenLastCalledWith({
      name: 'statement.detail',
      params: { wallet: 'w-1', id: 'e-1' },
    })

    push.mockClear()
    await wrapper.find('tbody tr a').trigger('click')
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('gives each row an id to scroll to and picks only the selected one', () => {
    const wrapper = render({ selectedId: 'r-1' })

    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.attributes('id')).toBe('reconciliation-r-2')
    expect(first!.attributes('data-picked')).toBeUndefined()
    expect(first!.classes()).not.toContain('bg-accent')
    expect(second!.attributes('id')).toBe('reconciliation-r-1')
    expect(second!.attributes('data-picked')).toBe('true')
    expect(second!.classes()).toContain('bg-accent')
  })

  it('keeps the footer outside the card and counts the reconciliations', () => {
    const wrapper = render({ total: 33, currentPage: 1 })

    const footer = wrapper.getComponent(ItemsTableFooter)
    expect(footer.text()).toContain('26–33 de 33 conciliações')
    expect(wrapper.find('[data-slot="card"]').element.contains(footer.element)).toBe(false)
    footer.vm.$emit('pageChanged', { currentPage: 0, pageSize: 50 })
    expect(wrapper.emitted('pageChanged')).toEqual([[{ currentPage: 0, pageSize: 50 }]])
  })

  it('says it is one reconciliation in the singular', () => {
    const wrapper = render({ reconciliations: reconciliations.slice(0, 1), total: 1 })

    expect(wrapper.text()).toContain('1–1 de 1 conciliação')
  })

  it('dims the rows while another page loads', () => {
    const wrapper = render({ loading: true })

    expect(wrapper.find('tbody').classes()).toContain('opacity-60')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('shows a skeleton under the title while the first page loads', () => {
    const wrapper = render({ reconciliations: [], total: 0, loading: true })

    expect(wrapper.find('h2').text()).toBe('Conciliações')
    expect(wrapper.find('[aria-label="Carregando..."]').exists()).toBe(true)
    expect(wrapper.find('[data-state="empty"]').exists()).toBe(false)
  })

  describe('with no reconciliation', () => {
    it('shows the compact empty state with the way to reconcile an active wallet', async () => {
      const wrapper = render({ reconciliations: [], total: 0 })

      const empty = wrapper.get('[data-state="empty"]')
      expect(empty.find('p').text()).toBe('Nenhuma conciliação ainda')
      expect(empty.find('p svg').exists()).toBe(false)
      expect(wrapper.find('table').exists()).toBe(false)
      expect(wrapper.findComponent(ItemsTableFooter).exists()).toBe(false)
      await empty.find('button').trigger('click')
      expect(empty.find('button').text()).toBe('Conciliar')
      expect(wrapper.emitted('reconcile')).toHaveLength(1)
    })

    it('does not offer to reconcile an inactive wallet', () => {
      const wrapper = render({ reconciliations: [], total: 0, canReconcile: false })

      expect(wrapper.get('[data-state="empty"]').text()).toBe('Nenhuma conciliação ainda')
      expect(wrapper.find('button').exists()).toBe(false)
    })
  })

  describe('when the first page fails to load', () => {
    it('shows the error under the title and asks again on retry', async () => {
      const wrapper = render({ reconciliations: [], total: 0, failed: true })

      const error = wrapper.get('[data-state="error"]')
      expect(wrapper.find('h2').text()).toBe('Conciliações')
      expect(error.attributes('role')).toBe('alert')
      expect(error.text()).toContain('Não foi possível carregar as conciliações')
      expect(wrapper.find('table').exists()).toBe(false)
      await error.find('button').trigger('click')
      expect(error.find('button').text()).toBe('Tentar de novo')
      expect(wrapper.emitted('retry')).toHaveLength(1)
    })

    it('keeps the rows on screen when only a later page fails', () => {
      const wrapper = render({ failed: true })

      expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    })
  })

  describe('on a small screen', () => {
    beforeEach(() => {
      useCompactViewport(true)
    })

    it('turns each reconciliation into a card, with the reason under the date', () => {
      const wrapper = render()

      expect(wrapper.find('table').exists()).toBe(false)
      const [first, second] = wrapper.findAll(
        '[data-layout="compact"] > div[data-picked], [data-layout="compact"] > div:not([data-slot])',
      )
      expect(first!.text()).toContain('20/11/2026 09:30')
      expect(first!.text()).toContain('12,40')
      expect(first!.text()).toContain('Rendimento do mês')
      expect(first!.text()).toContain('Informado: 4.812,34')
      expect(first!.text()).toContain('Carteira: 4.799,94')
      expect(first!.find('a').text()).toBe('Ver ajuste')
      expect(first!.find('a').attributes('href')).toBe('/statement/w-1/e-2/detail')
      expect(second!.text()).toContain('−35,00')
      expect(second!.text()).toContain('Informado: −20,00')
      expect(second!.text()).toContain('Carteira: 15,00')
    })

    it('opens the adjustment once from the link of the card', async () => {
      const { router, plugins } = statementPlugins()
      const wrapper = render({}, plugins)
      const push = vi.spyOn(router, 'push')

      await wrapper.find('[data-layout="compact"] a').trigger('click')
      await flushPromises()

      expect(push).toHaveBeenCalledTimes(1)
      expect(router.currentRoute.value.path).toBe('/statement/w-1/e-2/detail')
    })

    it('picks the selected card and gives it the id to scroll to', () => {
      const wrapper = render({ selectedId: 'r-1' })

      const picked = wrapper.get('[data-picked="true"]')
      expect(picked.attributes('id')).toBe('reconciliation-r-1')
      expect(picked.classes()).toContain('bg-accent')
    })
  })
})
