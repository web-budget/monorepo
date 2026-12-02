import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { compartmentsApi } from '@/api/compartments'
import { reconciliationsApi } from '@/api/reconciliations'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import WalletWarningsDialog from '@/components/wallets/WalletWarningsDialog.vue'
import { buttonWithText, mountView, problem, useCompactViewport } from '@/test/crud'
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
const old = walletOf({
  id: 'w-4',
  name: 'Conta antiga',
  bank: 'Banco Beta',
  active: false,
  currentBalance: -12.4,
  totalBalance: -12.4,
})

const balances: WalletBalancesView = {
  wallets: [old, digital, checking, cash],
  currentBalance: 1741.4,
  compartmentsBalance: 8400,
  totalBalance: 10141.4,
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
  return wrapper.findAll('tbody tr')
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
    useCompactViewport(false)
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

  it('lists every wallet by name with the free, piggy banks and total, and the grand total last', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Carteira',
      'Livre (R$)',
      'Cofrinhos (R$)',
      'Total (R$)',
      'Última conciliação',
      'Ações',
    ])
    const rows = rowsOf(wrapper)
    expect(rows.map((row) => row.findAll('td')[0]!.text())).toEqual([
      'Conta antiga InativaConta bancária · Banco Beta',
      'Conta corrente Conta bancária · Banco Alfa',
      'Conta digital Conta bancária · Banco Gama',
      'Dinheiro Pessoal',
    ])
    const checkingCells = rows[1]!.findAll('td')
    expect(checkingCells[1]!.text()).toBe('1.248,30')
    expect(checkingCells[2]!.text()).toBe('6.400,002 cofrinhos')
    expect(checkingCells[3]!.text()).toBe('7.648,30')
    expect(checkingCells[4]!.text()).toBe('28/11/2026')
    expect(rows[2]!.findAll('td')[2]!.text()).toContain('1 cofrinho')
    expect(rows[2]!.findAll('td')[2]!.text()).not.toContain('cofrinhos')
    const totals = wrapper.findAll('tfoot tr td')
    expect(totals.map((cell) => cell.text())).toEqual([
      'Total geral',
      '1.741,40',
      '8.400,00',
      '10.141,40',
      '',
      '',
    ])
  })

  it('shows a dash where there is no piggy bank and no reconciliation', async () => {
    const { wrapper } = await render()

    const cells = rowsOf(wrapper)[3]!.findAll('td')
    expect(cells[2]!.text()).toBe('—')
    expect(cells[4]!.text()).toBe('—')
  })

  it('writes a negative balance in red with the sign glued, and never signs the piggy banks', async () => {
    const { wrapper } = await render()

    const cells = rowsOf(wrapper)[0]!.findAll('td')
    expect(cells[1]!.text()).toBe('−12,40')
    expect(cells[1]!.find('.text-expense').exists()).toBe(true)
    expect(cells[3]!.text()).toBe('−12,40')
    expect(rowsOf(wrapper)[1]!.findAll('td')[2]!.find('.text-expense').exists()).toBe(false)
  })

  it('writes a negative grand total with the minus sign', async () => {
    vi.mocked(walletBalancesApi.balances).mockResolvedValue({
      ...balances,
      currentBalance: -5,
      totalBalance: -5,
    })
    const { wrapper } = await render()

    const totals = wrapper.findAll('tfoot tr td')
    expect(totals[1]!.text()).toBe('−5,00')
    expect(totals[3]!.text()).toBe('−5,00')
  })

  it('opens the balance of the wallet from the row and from its name', async () => {
    const { wrapper, router } = await render()

    await rowsOf(wrapper)[1]!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('balances.detail')
    expect(router.currentRoute.value.params.id).toBe('w-1')

    await router.push('/balances')
    await rowsOf(wrapper)[2]!.find('a').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.params.id).toBe('w-2')
  })

  it('sorts by the columns and starts by the wallet name', async () => {
    const { wrapper } = await render()
    const table = wrapper.getComponent(ItemsTable)

    expect(table.props() as Record<string, unknown>).toMatchObject({ sortedField: 'name' })
    table.vm.$emit('tableSorted', { sortField: 'totalBalance', sortOrder: 'desc' })
    await flushPromises()

    const names = rowsOf(wrapper).map((row) => row.findAll('td')[0]!.text())
    expect(names[0]).toContain('Conta corrente')
    expect(names[1]).toContain('Conta digital')
    expect(names[2]).toContain('Dinheiro')
    expect(names[3]).toContain('Conta antiga')
  })

  it('falls back to the name when the order asked is not one of its columns', async () => {
    const { wrapper } = await render()
    const table = wrapper.getComponent(ItemsTable)

    table.vm.$emit('tableSorted', { sortField: 'createdOn', sortOrder: 'desc' })
    await flushPromises()

    expect(rowsOf(wrapper)[0]!.findAll('td')[0]!.text()).toContain('Dinheiro')
    expect(table.props() as Record<string, unknown>).toMatchObject({ sortedOrder: 'desc' })
  })

  describe('the warning', () => {
    it('marks the row and puts the triangle by the free balance, only on that wallet', async () => {
      const { wrapper } = await render()

      const rows = rowsOf(wrapper)
      expect(rows.map((row) => row.attributes('data-state'))).toEqual([
        undefined,
        undefined,
        'selected',
        undefined,
      ])
      expect(wrapper.findAll('button[aria-label^="Avisos de"]')).toHaveLength(1)
      expect(
        rows[2]!.findAll('td')[1]!.find('button[aria-label="Avisos de Conta digital"]').exists(),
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

    it('does nothing from the dialog once the wallet is gone', async () => {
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
    it('shows the skeleton of the table while loading', async () => {
      vi.mocked(walletBalancesApi.balances).mockReturnValue(new Promise(() => undefined))

      const { wrapper } = await render()

      expect(wrapper.findAll('tbody tr[aria-label="Carregando..."]')).toHaveLength(3)
      expect(wrapper.find('[data-slot="balance-total"]').exists()).toBe(false)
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
      expect(rowsOf(wrapper)).toHaveLength(4)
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

  describe('on a small screen', () => {
    beforeEach(() => {
      useCompactViewport(true)
    })

    it('lists each wallet in a compact row with the total, the menu and the free and piggy banks', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('[data-layout="compact"] > div')
      expect(rows[1]!.text()).toContain('Conta corrente')
      expect(rows[1]!.text()).toContain('7.648,30')
      expect(rows[1]!.text()).toContain('Livre 1.248,30 · Cofrinhos 6.400,00')
      expect(rows[1]!.find('button[aria-label="Ações de Conta corrente"]').exists()).toBe(true)
      expect(rows[0]!.text()).toContain('Livre −12,40 · Inativa')
      expect(rows[3]!.text()).toContain('Livre 185,50')
      expect(rows[3]!.text()).not.toContain('Cofrinhos')
    })

    it('puts the triangle by the total and opens the dialog', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('[data-layout="compact"] > div')
      expect(wrapper.findAll('button[aria-label^="Avisos de"]')).toHaveLength(1)
      await rows[2]!.find('button[aria-label="Avisos de Conta digital"]').trigger('click')
      await flushPromises()

      expect(wrapper.getComponent(WalletWarningsDialog).props('wallet')?.id).toBe('w-2')
    })

    it('closes the list with the grand total row', async () => {
      const { wrapper } = await render()

      const total = wrapper.find('[data-slot="balance-total"]')
      expect(total.text()).toContain('Total geral')
      expect(total.text()).toContain('10.141,40')
      expect(total.text()).toContain('Livre 1.741,40 · Cofrinhos 8.400,00')
    })

    it('writes a negative grand total with the sign glued', async () => {
      vi.mocked(walletBalancesApi.balances).mockResolvedValue({
        ...balances,
        currentBalance: -5,
        totalBalance: -5,
      })
      const { wrapper } = await render()

      const total = wrapper.find('[data-slot="balance-total"]')
      expect(total.text()).toContain('−5,00')
      expect(total.text()).toContain('Livre −5,00')
    })
  })
})
