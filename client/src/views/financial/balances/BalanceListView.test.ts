import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { compartmentsApi } from '@/api/compartments'
import { reconciliationsApi } from '@/api/reconciliations'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import WalletWarningsDialog from '@/components/wallets/WalletWarningsDialog.vue'
import { buttonWithText, mountView, problem } from '@/test/crud'
import type { CompartmentView, WalletBalancesView, WalletBalanceView } from '@/types'
import BalanceListView from '@/views/financial/balances/BalanceListView.vue'

vi.mock('@/api/walletBalances')
vi.mock('@/api/compartments')
vi.mock('@/api/reconciliations')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

function walletOf(overrides: Partial<WalletBalanceView> & { id: string; name: string }) {
  return {
    type: 'BANK_ACCOUNT',
    active: true,
    bank: 'Banco Alfa',
    currentBalance: 0,
    compartmentsBalance: 0,
    totalBalance: 0,
    compartmentCount: 0,
    ...overrides,
  } as WalletBalanceView
}

const checking = walletOf({
  id: 'w-1',
  name: 'Conta corrente',
  currentBalance: 1248.3,
  compartmentsBalance: 6400,
  totalBalance: 7648.3,
  compartmentCount: 2,
  lastReconciliation: { id: 'r-1', createdOn: '2026-11-28T21:14:00', difference: 12.4 },
})
const digital = walletOf({
  id: 'w-2',
  name: 'Conta digital',
  bank: 'Banco Gama',
  currentBalance: 320,
  compartmentsBalance: 2000,
  totalBalance: 2320,
  compartmentCount: 1,
  upcomingInvoices: {
    total: 860,
    shortfall: 540,
    until: '2026-12-11',
    items: [
      {
        id: 'i-1',
        card: { id: 'c-1', name: 'Cartão Verde', lastFourDigits: '4821' },
        dueDate: '2026-12-07',
        value: 860,
        status: 'CLOSED',
      },
    ],
  },
})
const cash = walletOf({
  id: 'w-3',
  name: 'Dinheiro',
  type: 'PERSONAL',
  bank: undefined,
  currentBalance: 185.5,
  totalBalance: 185.5,
})
const fund = walletOf({
  id: 'w-5',
  name: 'Corretora',
  type: 'INVESTMENT',
  bank: 'Banco Delta',
  currentBalance: 900,
  totalBalance: 900,
})
const old = walletOf({
  id: 'w-4',
  name: 'Conta antiga',
  bank: 'Banco Beta',
  active: false,
  currentBalance: -12.4,
  totalBalance: -12.4,
})

const balances: WalletBalancesView = {
  wallets: [old, digital, checking, cash, fund],
  currentBalance: 2641.4,
  compartmentsBalance: 8400,
  totalBalance: 11041.4,
  shortfallCount: 1,
}

const piggyBank: CompartmentView = {
  id: 'k-1',
  name: 'Reserva',
  type: 'RESERVE',
  balance: 6400,
  statementEntryCount: 1,
  achieved: false,
  overdue: false,
}

function text(wrapper: { element: Element }) {
  const parts: string[] = []
  const walker = document.createTreeWalker(wrapper.element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    parts.push(node.textContent ?? '')
  }
  return parts
    .join(' ')
    .replace(/[\s ]+/g, ' ')
    .trim()
}

const leaf = { render: () => h('div') }
const extraRoutes = [
  { path: '/financial/statement', name: 'statement', component: leaf },
  { path: '/financial/transfers/create', name: 'transfers.create', component: leaf },
  { path: '/registration/wallets', name: 'wallets', component: leaf },
]

async function render(roles: string[] = ['FINANCIAL']) {
  return mountView(
    BalanceListView,
    'balances',
    {},
    { auth: { session: { roles } } },
    undefined,
    extraRoutes,
  )
}

function rowsOf(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  return wrapper.findAll('[data-slot="balance-row"]')
}

function groupOf(wrapper: Awaited<ReturnType<typeof render>>['wrapper'], type: string) {
  return wrapper.get(`[data-group="${type}"]`)
}

async function chooseAction(
  wrapper: Awaited<ReturnType<typeof render>>['wrapper'],
  name: string,
  label: string,
) {
  await wrapper.find(`button[aria-label="Ações de ${name}"]`).trigger('keydown', { key: 'Enter' })
  await flushPromises()
  const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!item) {
    throw new Error(`no menu item "${label}"`)
  }
  if (item.hasAttribute('data-disabled')) {
    return false
  }
  item.click()
  await flushPromises()
  return true
}

describe('BalanceListView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.mocked(walletBalancesApi.balances).mockResolvedValue(balances)
    vi.mocked(compartmentsApi.findAll).mockResolvedValue([piggyBank])
    vi.mocked(reconciliationsApi.findBalance).mockResolvedValue({
      freeBalance: 1248.3,
      totalBalance: 7648.3,
      compartments: [],
    })
  })

  it('introduces the screen and offers to transfer', async () => {
    const { wrapper, router } = await render()

    expect(wrapper.find('h1').text()).toBe('Saldos')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'O que há em cada carteira, livre e nos cofrinhos.',
    )
    await buttonWithText(wrapper, 'Transferir').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('transfers.create')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('opens with the grand total, the free balance and the piggy banks', async () => {
    const { wrapper } = await render()

    const hero = wrapper.get('[data-slot="balance-hero"]')
    expect(text(hero.get('[data-slot="balance-hero-total"]'))).toBe('R$ 11.041,40')
    expect(hero.text()).toContain('Total geral')
    expect(text(hero.get('[data-slot="balance-hero-free"]'))).toBe('Livre R$ 2.641,40')
    expect(text(hero.get('[data-slot="balance-hero-compartments"]'))).toBe(
      '3 cofrinhos R$ 8.400,00',
    )
  })

  it('says one piggy bank in the singular', async () => {
    vi.mocked(walletBalancesApi.balances).mockResolvedValue({ ...balances, wallets: [digital] })
    const { wrapper } = await render()

    expect(
      text(wrapper.get('[data-slot="balance-hero"] [data-slot="balance-hero-compartments"]')),
    ).toContain('1 cofrinho R$')
  })

  it('writes a negative grand total with the minus sign in red', async () => {
    vi.mocked(walletBalancesApi.balances).mockResolvedValue({
      ...balances,
      currentBalance: -5,
      totalBalance: -5,
    })
    const { wrapper } = await render()

    const total = wrapper.get('[data-slot="balance-hero-total"]')
    expect(text(total)).toBe('−R$ 5,00')
    expect(total.classes()).toContain('text-expense')
    expect(text(wrapper.get('[data-slot="balance-hero-free"]'))).toBe('Livre −R$ 5,00')
  })

  describe('the bar by type', () => {
    it('divides the total between the types, each with its own color', async () => {
      const { wrapper } = await render()

      const bar = wrapper.get('[data-slot="balance-types-bar"]')
      expect(bar.attributes('aria-label')).toBe(
        'Total por tipo: Contas bancárias 90%, Investimentos 8%, Pessoais 2%',
      )
      const bands = bar.findAll('span')
      expect(bands.map((band) => band.attributes('data-type'))).toEqual([
        'BANK_ACCOUNT',
        'INVESTMENT',
        'PERSONAL',
      ])
      expect(bands.map((band) => band.classes()[0])).toEqual([
        'bg-chart-1',
        'bg-chart-2',
        'bg-chart-3',
      ])
      expect(Number.parseFloat(bands[0]!.attributes('style')!.replace('width: ', ''))).toBeCloseTo(
        90.17,
        1,
      )
    })

    it('keeps the color of each type when one is missing', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [checking, cash],
      })
      const { wrapper } = await render()

      const bands = wrapper.get('[data-slot="balance-types-bar"]').findAll('span')
      expect(bands.map((band) => band.classes()[0])).toEqual(['bg-chart-1', 'bg-chart-3'])
      expect(wrapper.find('[data-legend="INVESTMENT"]').exists()).toBe(false)
    })

    it('lists each type with its subtotal in the legend, in red when negative', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [old, fund],
      })
      const { wrapper } = await render()

      const legend = wrapper.findAll('[data-legend]')
      expect(legend.map((entry) => text(entry))).toEqual([
        'Contas bancárias −R$ 12,40',
        'Investimentos R$ 900,00',
      ])
      expect(legend[0]!.find('.text-expense').exists()).toBe(true)
      expect(legend[1]!.find('.text-expense').exists()).toBe(false)
    })

    it('gives no band to a type that is not positive', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [old, fund],
      })
      const { wrapper } = await render()

      const widths = wrapper
        .get('[data-slot="balance-types-bar"]')
        .findAll('span')
        .map((band) => band.attributes('style'))
      expect(widths).toEqual(['width: 0%;', 'width: 100%;'])
    })

    it('still names the types in the label when nothing is positive', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [old],
      })
      const { wrapper } = await render()

      const bar = wrapper.get('[data-slot="balance-types-bar"]')
      expect(bar.attributes('aria-label')).toBe('Total por tipo: Contas bancárias 0%')
      expect(bar.findAll('span').map((band) => band.attributes('style'))).toEqual(['width: 0%;'])
    })
  })

  describe('the groups', () => {
    it('shows a card by type, in the fixed order, without the types that have no wallet', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [cash, checking],
      })
      const { wrapper } = await render()

      expect(
        wrapper.findAll('[data-group]').map((group) => group.attributes('data-group')),
      ).toEqual(['BANK_ACCOUNT', 'PERSONAL'])
    })

    it('titles each card with the type, the count of wallets and the subtotal', async () => {
      const { wrapper } = await render()

      const groups = wrapper.findAll('[data-group]')
      expect(groups.map((group) => group.attributes('data-group'))).toEqual([
        'BANK_ACCOUNT',
        'INVESTMENT',
        'PERSONAL',
      ])
      expect(text(groups[0]!.get('h2'))).toBe('Contas bancárias 3')
      expect(text(groups[1]!.get('h2'))).toBe('Investimentos 1')
      expect(text(groups[2]!.get('h2'))).toBe('Pessoais 1')
      expect(groups.map((group) => text(group.get('[data-slot="balance-subtotal"]')))).toEqual([
        'R$ 9.955,90',
        'R$ 900,00',
        'R$ 185,50',
      ])
    })

    it('counts the inactive wallet in the subtotal and writes a negative subtotal in red', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [old, cash],
      })
      const { wrapper } = await render()

      const subtotal = groupOf(wrapper, 'BANK_ACCOUNT').get('[data-slot="balance-subtotal"]')
      expect(text(subtotal)).toBe('−R$ 12,40')
      expect(subtotal.classes()).toContain('text-expense')
    })

    it('lists the wallets of each type by name, the inactive one included', async () => {
      const { wrapper } = await render()

      expect(rowsOf(wrapper).map((row) => text(row.get('a')))).toEqual([
        'Conta antiga',
        'Conta corrente',
        'Conta digital',
        'Corretora',
        'Dinheiro',
      ])
      expect(text(rowsOf(wrapper)[0]!)).toContain('Inativa')
      expect(text(rowsOf(wrapper)[1]!)).not.toContain('Inativa')
    })

    it('does not offer to sort and does not show the last reconciliation', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('table').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Última conciliação')
      expect(wrapper.find('[data-slot="balance-total"]').exists()).toBe(true)
    })
  })

  describe('the row of the wallet', () => {
    it('shows the name with the bank below it, and no bank when there is none', async () => {
      const { wrapper } = await render()

      const rows = rowsOf(wrapper)
      expect(text({ element: rows[1]!.get('a').element.parentElement!.parentElement! })).toBe(
        'Conta corrente Banco Alfa',
      )
      expect(text(rows[4]!)).toContain('Dinheiro')
      expect(text(rows[4]!)).not.toContain('Banco')
    })

    it('puts the total as the largest figure, with the free balance and piggy banks below', async () => {
      const { wrapper } = await render()

      const row = rowsOf(wrapper)[1]!
      const total = row.get('[data-slot="balance-total"]')
      expect(text(total)).toBe('R$ 7.648,30')
      expect(total.classes()).toContain('text-xl')
      expect(text(row.get('[data-slot="balance-free"]'))).toBe('Livre R$ 1.248,30')
      expect(text(row.get('[data-slot="balance-compartments"]'))).toBe('2 cofrinhos R$ 6.400,00')
    })

    it('shows a dash where the wallet has no piggy bank', async () => {
      const { wrapper } = await render()

      expect(text(rowsOf(wrapper)[4]!.get('[data-slot="balance-compartments"]'))).toBe(
        'Cofrinhos —',
      )
    })

    it('writes a negative balance in red with the sign glued, and never signs the piggy banks', async () => {
      const { wrapper } = await render()

      const row = rowsOf(wrapper)[0]!
      expect(text(row.get('[data-slot="balance-total"]'))).toBe('−R$ 12,40')
      expect(row.get('[data-slot="balance-total"]').classes()).toContain('text-expense')
      expect(text(row.get('[data-slot="balance-free"]'))).toBe('Livre −R$ 12,40')
      expect(
        rowsOf(wrapper)[1]!
          .get('[data-slot="balance-compartments"] [data-slot="currency"]')
          .classes(),
      ).not.toContain('text-expense')
    })

    it('measures the ruler against the largest wallet of the same type', async () => {
      const { wrapper } = await render()

      const widthOf = (index: number) =>
        Number.parseFloat(
          rowsOf(wrapper)
            [index]!.get('[data-slot="balance-ruler"]')
            .attributes('style')!
            .replace('width: ', ''),
        )
      expect(widthOf(1)).toBe(100)
      expect(widthOf(2)).toBeCloseTo(30.33, 1)
      expect(widthOf(0)).toBe(0)
      expect(widthOf(3)).toBe(100)
      expect(widthOf(4)).toBe(100)
    })

    it('divides the ruler between the free balance and the piggy banks', async () => {
      const { wrapper } = await render()

      const ruler = rowsOf(wrapper)[1]!.get('[data-slot="balance-ruler"]')
      expect(ruler.attributes('role')).toBe('img')
      expect(ruler.attributes('aria-label')).toBe('Livre 16%, cofrinhos 84%')
      const [free, compartments] = ruler.findAll('span')
      expect(Number.parseFloat(free!.attributes('style')!.replace('width: ', ''))).toBeCloseTo(
        16.32,
        1,
      )
      expect(free!.classes()).toContain('bg-primary')
      expect(compartments!.classes()).toContain('bg-primary/35')
    })

    it('has no bar for a wallet without anything positive', async () => {
      const { wrapper } = await render()

      const ruler = rowsOf(wrapper)[0]!.get('[data-slot="balance-ruler"]')
      expect(ruler.attributes('aria-label')).toBe('Livre 0%, cofrinhos 0%')
    })

    it('opens the balance of the wallet from the row and from its name', async () => {
      const { wrapper, router } = await render()

      await rowsOf(wrapper)[1]!.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('balances.detail')
      expect(router.currentRoute.value.params.id).toBe('w-1')

      await router.push('/balances')
      await rowsOf(wrapper)[2]!.get('a').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.params.id).toBe('w-2')
    })
  })

  describe('the warning', () => {
    it('marks the row and puts the triangle by the free balance, only on that wallet', async () => {
      const { wrapper } = await render()

      const rows = rowsOf(wrapper)
      expect(rows.map((row) => row.attributes('data-shortfall'))).toEqual([
        undefined,
        undefined,
        'true',
        undefined,
        undefined,
      ])
      expect(rows[2]!.classes()).toContain('shadow-[inset_3px_0_0_var(--highlight)]')
      expect(wrapper.findAll('button[aria-label^="Avisos de"]')).toHaveLength(1)
      expect(
        rows[2]!
          .get('[data-slot="balance-free"]')
          .find('button[aria-label="Avisos de Conta digital"]')
          .exists(),
      ).toBe(true)
    })

    it('opens the dialog of the wallet without opening its balance', async () => {
      const { wrapper, router } = await render()

      await wrapper.find('button[aria-label="Avisos de Conta digital"]').trigger('click')
      await flushPromises()

      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')?.id).toBe('w-2')
      expect(router.currentRoute.value.name).not.toBe('balances.detail')
    })

    it('closes the dialog', async () => {
      const { wrapper } = await render()
      await wrapper.find('button[aria-label="Avisos de Conta digital"]').trigger('click')
      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')).not.toBeNull()

      wrapper.getComponent(WalletWarningsDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')).toBeNull()
    })

    it('goes to the balance of the wallet from the dialog', async () => {
      const { wrapper, router } = await render()
      await wrapper.find('button[aria-label="Avisos de Conta digital"]').trigger('click')

      wrapper.getComponent(WalletWarningsDialog).vm.$emit('view')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('balances.detail')
      expect(router.currentRoute.value.params.id).toBe('w-2')
      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')).toBeNull()
    })

    it('goes to a transfer from the wallet from the dialog', async () => {
      const { wrapper, router } = await render()
      await wrapper.find('button[aria-label="Avisos de Conta digital"]').trigger('click')

      wrapper.getComponent(WalletWarningsDialog).vm.$emit('transfer')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('transfers.create')
      expect(router.currentRoute.value.query).toEqual({ from: 'w-2' })
    })

    it('opens the withdrawal of the wallet from the dialog, with its piggy banks loaded', async () => {
      const { wrapper } = await render()
      await wrapper.find('button[aria-label="Avisos de Conta digital"]').trigger('click')

      wrapper.getComponent(WalletWarningsDialog).vm.$emit('withdraw')
      await flushPromises()

      expect(compartmentsApi.findAll).toHaveBeenCalledWith('w-2')
      const dialog = wrapper.getComponent(CompartmentMovementDialog)
      expect(dialog.props('request')).toEqual({ direction: 'WITHDRAWAL', compartmentId: undefined })
      expect(dialog.props('walletName')).toBe('Conta digital')
      expect(dialog.props('freeBalance')).toBe(320)
      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')).toBeNull()
    })

    it('opens a transfer without a wallet from the dialog once the wallet is gone', async () => {
      const { wrapper, router } = await render()
      const dialog = wrapper.getComponent(WalletWarningsDialog)

      dialog.vm.$emit('withdraw')
      dialog.vm.$emit('view')
      dialog.vm.$emit('transfer')
      await flushPromises()

      expect(compartmentsApi.findAll).not.toHaveBeenCalled()
      expect(router.currentRoute.value.name).toBe('transfers.create')
      expect(router.currentRoute.value.query).toEqual({})
    })
  })

  describe('the menu of the row', () => {
    it('does not open the balance of the wallet from a click on the menu', async () => {
      const { wrapper, router } = await render()

      await wrapper.get('button[aria-label="Ações de Conta corrente"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).not.toBe('balances.detail')
    })

    it('offers saving, withdrawing and reconciling, then the statement and the transfer', async () => {
      const { wrapper } = await render()

      await wrapper
        .find('button[aria-label="Ações de Conta corrente"]')
        .trigger('keydown', { key: 'Enter' })
      await flushPromises()

      expect(
        [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
          item.textContent?.trim(),
        ),
      ).toEqual(['Guardar', 'Resgatar', 'Conciliar', 'Ver extrato', 'Transferir'])
    })

    it('opens the deposit with the piggy banks of the wallet loaded', async () => {
      const { wrapper } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Guardar')

      expect(compartmentsApi.findAll).toHaveBeenCalledWith('w-1')
      const dialog = wrapper.getComponent(CompartmentMovementDialog)
      expect(dialog.props('request')?.direction).toBe('DEPOSIT')
      expect(dialog.props('freeBalance')).toBe(1248.3)
      expect(dialog.props('compartments')).toEqual([piggyBank])
    })

    it('opens the withdrawal', async () => {
      const { wrapper } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Resgatar')

      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')?.direction).toBe(
        'WITHDRAWAL',
      )
    })

    it('does not open the dialog and shows the error when the piggy banks cannot be loaded', async () => {
      vi.mocked(compartmentsApi.findAll).mockRejectedValue(problem(500))
      const { wrapper } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Guardar')

      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')).toBeNull()
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })

    it('saves in a piggy bank, tells it and reloads the balances', async () => {
      vi.mocked(compartmentsApi.move).mockResolvedValue({} as never)
      const { wrapper } = await render()
      await chooseAction(wrapper, 'Conta corrente', 'Guardar')

      wrapper
        .getComponent(CompartmentMovementDialog)
        .vm.$emit('move', 'k-1', { direction: 'DEPOSIT', value: 100, note: null })
      await flushPromises()

      expect(compartmentsApi.move).toHaveBeenCalledWith('w-1', 'k-1', {
        direction: 'DEPOSIT',
        value: 100,
        note: null,
      })
      expect(toast.success).toHaveBeenCalledWith('Guardado em Reserva', {
        description: '100,00 saíram do saldo livre de Conta corrente.',
        duration: 4000,
      })
      expect(walletBalancesApi.balances).toHaveBeenCalledTimes(2)
    })

    it('closes the movement dialog', async () => {
      const { wrapper } = await render()
      await chooseAction(wrapper, 'Conta corrente', 'Guardar')

      wrapper.getComponent(CompartmentMovementDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')).toBeNull()
    })

    it.each([
      ['Guardar', 'Dinheiro'],
      ['Resgatar', 'Dinheiro'],
      ['Guardar', 'Conta antiga'],
      ['Resgatar', 'Conta antiga'],
      ['Conciliar', 'Conta antiga'],
    ])('does not offer %s on %s', async (label, name) => {
      const { wrapper } = await render()

      const done = await chooseAction(wrapper, name, label)

      expect(done).toBe(false)
      expect(compartmentsApi.findAll).not.toHaveBeenCalled()
    })

    it('reconciles the wallet from the dialog and reloads the balances', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 1 },
      } as never)
      const { wrapper } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Conciliar')
      const dialog = wrapper.getComponent(ReconcileDialog)
      expect(dialog.props('wallet')).toMatchObject({ id: 'w-1', balance: 7648.3 })

      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 7649.3,
        shownBalance: 7648.3,
        reason: 'Centavos',
      })
      await flushPromises()

      expect(reconciliationsApi.reconcile).toHaveBeenCalledWith('w-1', {
        informedBalance: 7649.3,
        shownBalance: 7648.3,
        reason: 'Centavos',
      })
      expect(walletBalancesApi.balances).toHaveBeenCalledTimes(2)
    })

    it('closes the reconciliation without reconciling', async () => {
      const { wrapper } = await render()
      await chooseAction(wrapper, 'Conta corrente', 'Conciliar')

      wrapper.getComponent(ReconcileDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(ReconcileDialog).props('wallet')).toBeNull()
    })

    it('opens the statement of the wallet', async () => {
      const { wrapper, router } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Ver extrato')

      expect(router.currentRoute.value.name).toBe('statement')
      expect(router.currentRoute.value.query).toEqual({ wallet: 'w-1' })
    })

    it('starts a transfer from the wallet', async () => {
      const { wrapper, router } = await render()

      await chooseAction(wrapper, 'Conta corrente', 'Transferir')

      expect(router.currentRoute.value.name).toBe('transfers.create')
      expect(router.currentRoute.value.query).toEqual({ from: 'w-1' })
    })
  })

  describe('the states', () => {
    it('shows the skeleton of the total and of one card while loading', async () => {
      vi.mocked(walletBalancesApi.balances).mockReturnValue(new Promise(() => undefined))

      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="balance-hero-skeleton"]').exists()).toBe(true)
      expect(wrapper.find('[data-slot="balance-hero-total"]').exists()).toBe(false)
      expect(wrapper.findAll('[data-slot="balance-skeleton-row"]')).toHaveLength(4)
      expect(wrapper.findAll('[data-slot="balance-skeleton-row"]')[3]!.classes()).toContain(
        'max-md:hidden',
      )
      expect(wrapper.findAll('[data-slot="balance-row"]')).toHaveLength(0)
    })

    it('says the balances could not be loaded and tries again', async () => {
      vi.mocked(walletBalancesApi.balances).mockRejectedValueOnce(problem(500))
      const { wrapper } = await render()

      const state = wrapper.find('[data-state="error"]')
      expect(state.text()).toContain('Não foi possível carregar os saldos')
      expect(state.text()).toContain('Erro de comunicação com o servidor.')
      expect(wrapper.find('table').exists()).toBe(false)

      await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
      expect(rowsOf(wrapper)).toHaveLength(5)
    })

    it('says there is no active wallet and leads to the wallets for who can register them', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        wallets: [],
      })
      const { wrapper, router } = await render(['FINANCIAL', 'REGISTRATION'])

      const state = wrapper.find('[data-state="empty"]')
      expect(state.text()).toContain('Nenhuma carteira ativa')
      expect(state.text()).toContain('As carteiras são criadas em Cadastros.')
      await buttonWithText(wrapper, 'Ir para Carteiras').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('wallets')
    })

    it('does not lead to the wallets for who cannot register them', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({ ...balances, wallets: [] })
      const { wrapper } = await render()

      expect(wrapper.find('[data-state="empty"]').exists()).toBe(true)
      expect(wrapper.find('[data-state="empty"] button').exists()).toBe(false)
    })
  })
})
