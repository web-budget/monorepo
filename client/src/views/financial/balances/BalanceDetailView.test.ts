import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { compartmentsApi } from '@/api/compartments'
import { reconciliationsApi } from '@/api/reconciliations'
import { walletBalancesApi } from '@/api/walletBalances'
import CompartmentFormDialog from '@/components/compartments/CompartmentFormDialog.vue'
import CompartmentMovementDialog from '@/components/compartments/CompartmentMovementDialog.vue'
import DeleteCompartmentDialog from '@/components/compartments/DeleteCompartmentDialog.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import ReconciliationHistory from '@/components/wallets/ReconciliationHistory.vue'
import { buttonWithText, mountView, pageOf, problem, useCompactViewport } from '@/test/crud'
import type { CompartmentView, ReconciliationView, WalletBalanceView } from '@/types'
import BalanceDetailView from '@/views/financial/balances/BalanceDetailView.vue'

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

const wallet: WalletBalanceView = {
  id: 'w-1',
  name: 'Conta corrente',
  type: 'BANK_ACCOUNT',
  active: true,
  bank: 'Banco Alfa',
  agency: '0001',
  number: '23456-7',
  currentBalance: 1248.3,
  compartmentsBalance: 6400,
  totalBalance: 7648.3,
  compartmentCount: 2,
  lastEntryOn: '2026-11-30T18:42:00',
}

const withoutPiggyBanks: WalletBalanceView = {
  ...wallet,
  currentBalance: 185.5,
  compartmentsBalance: 0,
  totalBalance: 185.5,
  compartmentCount: 0,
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

function invoiceOf(id: string, dueDate: string, value: number) {
  return {
    id,
    card: { id: `c-${id}`, name: `Cartão ${id}`, lastFourDigits: '4821' },
    dueDate,
    value,
    status: 'CLOSED' as const,
  }
}

function withInvoices(items: ReturnType<typeof invoiceOf>[], base = wallet): WalletBalanceView {
  const total = items.reduce((sum, item) => sum + item.value, 0)
  return {
    ...base,
    upcomingInvoices: {
      total,
      shortfall: Math.max(0, total - base.currentBalance),
      until: '2026-12-11',
      items,
    },
  }
}

const leaf = { render: () => h('div') }
const extraRoutes = [
  { path: '/financial/statement', name: 'statement', component: leaf },
  { path: '/financial/transfers/create', name: 'transfers.create', component: leaf },
  { path: '/statement/:wallet/:id/detail', name: 'statement.detail', component: leaf },
  {
    path: '/balances/:id/compartments/:compartmentId/detail',
    name: 'balances.compartments.detail',
    component: leaf,
  },
]

function reconciliationOf(index: number, overrides: Partial<ReconciliationView> = {}) {
  return {
    id: `r-${index}`,
    createdOn: `2026-11-${String(30 - index).padStart(2, '0')}T09:30:00`,
    informedBalance: 110,
    walletBalance: 100,
    difference: 10,
    reason: `Motivo ${index}`,
    entryId: `e-${index}`,
    ...overrides,
  }
}

const history = [reconciliationOf(2), reconciliationOf(1, { difference: -35, informedBalance: -5 })]

async function render(
  view: WalletBalanceView = wallet,
  location = '/balances/w-1/detail',
  rows = history,
  total = rows.length,
) {
  vi.mocked(walletBalancesApi.findById).mockResolvedValue(view)
  vi.mocked(compartmentsApi.findAll).mockResolvedValue(view.compartmentCount > 0 ? [piggyBank] : [])
  vi.mocked(reconciliationsApi.findAll).mockResolvedValue(pageOf(rows, total))
  return mountView(BalanceDetailView, 'balances', { id: 'w-1' }, {}, location, extraRoutes)
}

function historyCalls() {
  return vi.mocked(reconciliationsApi.findAll).mock.calls
}

describe('BalanceDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(reconciliationsApi.findBalance).mockResolvedValue({
      freeBalance: 1248.3,
      totalBalance: 7648.3,
      compartments: [],
    })
    document.body.replaceChildren()
    useCompactViewport(false)
    vi.mocked(reconciliationsApi.findAll).mockResolvedValue(pageOf([]))
  })

  describe('the header', () => {
    it('names the wallet with its type, the bank and the account', async () => {
      const { wrapper } = await render()

      expect(walletBalancesApi.findById).toHaveBeenCalledWith('w-1')
      expect(wrapper.find('h1').text()).toBe('Conta corrente')
      expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
        'Conta bancária',
      )
      expect(
        wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent,
      ).not.toContain('Inativa')
      const description = wrapper.find('[data-slot="page-description"]')
      expect(description.text()).toBe('Banco Alfa · 0001 / 23456-7')
      expect(description.find('.font-mono').text()).toBe('0001 / 23456-7')
    })

    it('leaves the account out when the wallet has a bank but no agency or number', async () => {
      const { wrapper } = await render({ ...wallet, agency: null, number: undefined })

      expect(wrapper.find('[data-slot="page-description"]').text()).toBe('Banco Alfa')
    })

    it('keeps one part of the account when the other is missing', async () => {
      const { wrapper } = await render({ ...wallet, agency: undefined })

      expect(wrapper.find('[data-slot="page-description"]').text()).toBe('Banco Alfa · 23456-7')
    })

    it('says cash for a wallet without bank', async () => {
      const { wrapper } = await render({ ...wallet, type: 'PERSONAL', bank: null })

      expect(wrapper.find('[data-slot="page-description"]').text()).toBe('Dinheiro em espécie')
      expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
        'Pessoal',
      )
    })

    it('offers the statement and the transfer, and reconciling as the main action, but not editing', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="page-actions"]').text()).toBe(
        'Ver extratoTransferirConciliar',
      )
      expect(wrapper.find('a[href="/financial/statement?wallet=w-1"]').text()).toBe('Ver extrato')
      expect(
        wrapper
          .find('[data-slot="page-actions"] a[href="/financial/transfers/create?from=w-1"]')
          .text(),
      ).toBe('Transferir')
      expect(wrapper.text()).not.toContain('Editar')
      expect(wrapper.text()).not.toContain('Excluir carteira')
    })

    it('marks an inactive wallet and freezes the transfer and the reconciliation', async () => {
      const { wrapper } = await render({ ...wallet, active: false })

      expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
        'Inativa',
      )
      expect(buttonWithText(wrapper, 'Transferir').attributes('disabled')).toBeDefined()
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeDefined()
      expect(wrapper.find('a[href="/financial/statement?wallet=w-1"]').exists()).toBe(true)
    })

    it('shows only the title while the wallet is loading', async () => {
      vi.mocked(walletBalancesApi.findById).mockReturnValue(new Promise(() => undefined))
      vi.mocked(compartmentsApi.findAll).mockReturnValue(new Promise(() => undefined))

      const { wrapper } = await mountView(BalanceDetailView, 'balances', { id: 'w-1' })

      expect(wrapper.find('h1').text()).toBe('Detalhando')
      expect(wrapper.find('dl').exists()).toBe(false)
      expect(wrapper.find('[data-slot="page-actions"]').exists()).toBe(false)
    })

    it('shows the server error when the wallet cannot be loaded', async () => {
      vi.mocked(walletBalancesApi.findById).mockRejectedValue(problem(404))
      vi.mocked(compartmentsApi.findAll).mockResolvedValue([])

      const { wrapper } = await mountView(BalanceDetailView, 'balances', { id: 'w-9' })

      expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
        'O recurso solicitado não existe',
      )
    })
  })

  describe('the balance', () => {
    it('shows the sections, in the order of the design', async () => {
      const { wrapper } = await render()

      expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
        'Saldo',
        'Movimentação',
        'Cofrinhos',
        'Conciliações',
      ])
    })

    it('splits the total between the free balance and the piggy banks', async () => {
      const { wrapper } = await render()

      const split = wrapper.find('[data-slot="balance-split"]')
      expect(split.text()).toMatch(/Livre\s*R\$\s?1\.248,30/)
      expect(split.text()).toMatch(/Nos cofrinhos\s*R\$\s?6\.400,00/)
      expect(split.text()).toMatch(/Total\s*R\$\s?7\.648,30/)
      const bar = split.find('[role="img"]')
      expect(bar.attributes('aria-label')).toBe('Livre 16%, cofrinhos 84%')
      const free = (bar.element.children[0] as HTMLElement).style.width
      expect(Number.parseFloat(free)).toBeCloseTo(16.32, 1)
      expect(split.text()).toContain('Livre')
      expect(split.text()).toContain('Cofrinhos')
    })

    it('moves a balance to the next line when the values do not fit side by side', async () => {
      const { wrapper } = await render()

      const balances = wrapper.get('[data-slot="balance-split"] > div')
      expect(balances.classes()).toEqual(
        expect.arrayContaining(['flex', 'flex-wrap', '*:min-w-fit']),
      )
    })

    it('gives the whole bar to the piggy banks when the free balance is negative', async () => {
      const { wrapper } = await render({
        ...wallet,
        currentBalance: -100,
        compartmentsBalance: 500,
        totalBalance: 400,
      })

      const split = wrapper.find('[data-slot="balance-split"]')
      expect((split.find('[role="img"]').element.children[0] as HTMLElement).style.width).toBe('0%')
      expect(split.text()).toMatch(/−R\$\s?100,00/)
      expect(split.find('.text-expense').exists()).toBe(true)
    })

    it('does not divide by zero when the total is not positive', async () => {
      const { wrapper } = await render({
        ...wallet,
        currentBalance: 0,
        compartmentsBalance: 0,
        totalBalance: -30,
      })

      const bar = wrapper.find('[data-slot="balance-split"] [role="img"]')
      expect((bar.element.children[0] as HTMLElement).style.width).toBe('0%')
      expect((bar.element.children[1] as HTMLElement).style.width).toBe('100%')
    })

    it('shows only the current balance, without bar, when there are no piggy banks', async () => {
      const { wrapper } = await render(withoutPiggyBanks)

      expect(wrapper.find('[data-slot="balance-split"]').exists()).toBe(false)
      expect(wrapper.text()).toContain('Saldo atual')
      expect(wrapper.text()).toMatch(/R\$\s?185,50/)
      expect(wrapper.text()).not.toContain('Nos cofrinhos')
    })

    it('writes a negative current balance in red with the sign glued', async () => {
      const { wrapper } = await render({ ...withoutPiggyBanks, currentBalance: -12.4 })

      expect(wrapper.text()).toMatch(/−R\$\s?12,40/)
      expect(wrapper.find('.text-expense').exists()).toBe(true)
    })

    it('shows the last entry and a dash when there is none', async () => {
      const first = await render()
      expect(first.wrapper.text()).toContain('30/11/2026 18:42')
      first.wrapper.unmount()

      const second = await render({ ...wallet, lastEntryOn: null })
      expect(second.wrapper.text()).toContain('---')
    })
  })

  describe('the last reconciliation', () => {
    it('shows the date and time, with the credit adjustment under it', async () => {
      const { wrapper } = await render({
        ...wallet,
        lastReconciliation: { id: 'r-2', createdOn: '2026-11-28T21:14:00', difference: 12.4 },
      })

      expect(wrapper.text()).toContain('28/11/2026 21:14')
      expect(wrapper.text()).toContain('Ajuste de crédito de 12,40')
      expect(wrapper.text()).not.toContain('Nenhuma ainda')
    })

    it('says debit and shows the amount without a sign', async () => {
      const { wrapper } = await render({
        ...wallet,
        lastReconciliation: { id: 'r-1', createdOn: '2026-11-10T18:05:00', difference: -35 },
      })

      expect(wrapper.text()).toContain('10/11/2026 18:05')
      expect(wrapper.text()).toContain('Ajuste de débito de 35,00')
    })

    it.each([[undefined], [null]])('says there is none yet when it is %s', async (last) => {
      const { wrapper } = await render({ ...wallet, lastReconciliation: last })

      expect(wrapper.text()).toContain('Nenhuma ainda')
    })
  })

  describe('the shortfall alert', () => {
    it('is not shown when the free balance covers the invoices', async () => {
      const { wrapper } = await render(withInvoices([invoiceOf('a', '2026-12-07', 100)]))

      expect(wrapper.find('[data-slot="shortfall-alert"]').exists()).toBe(false)
    })

    it('is not shown without upcoming invoices', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="shortfall-alert"]').exists()).toBe(false)
    })

    it('tells the invoice, the card, the value and how much is missing', async () => {
      const { wrapper } = await render(
        withInvoices([invoiceOf('Verde', '2026-12-07', 860)], {
          ...wallet,
          currentBalance: 320,
        }),
      )

      const alert = wrapper.find('[data-slot="shortfall-alert"]')
      expect(alert.text()).toContain('O saldo livre não cobre a fatura de 07/12')
      expect(alert.text()).toContain('Cartão Verde, 860,00. Faltam 540,00.')
    })

    it('counts the invoices and dates each one when there is more than one', async () => {
      const { wrapper } = await render(
        withInvoices([invoiceOf('A', '2026-12-02', 700), invoiceOf('B', '2026-12-09', 600)], {
          ...wallet,
          currentBalance: 300,
        }),
      )

      const alert = wrapper.find('[data-slot="shortfall-alert"]')
      expect(alert.text()).toContain('O saldo livre não cobre 2 faturas')
      expect(alert.text()).toContain('Cartão A, vence 02/12/2026, 700,00. Faltam 400,00.')
      expect(alert.text()).toContain('Cartão B, vence 09/12/2026, 600,00. Faltam 600,00.')
    })

    it('offers to withdraw from the piggy banks and to transfer', async () => {
      const { wrapper } = await render(
        withInvoices([invoiceOf('A', '2026-12-07', 2000)], { ...wallet, currentBalance: 320 }),
      )
      const alert = wrapper.find('[data-slot="shortfall-alert"]')

      expect(alert.find('a[href="/financial/transfers/create?from=w-1"]').text()).toBe('Transferir')
      await alert
        .findAll('button')
        .find((button) => button.text() === 'Resgatar')!
        .trigger('click')

      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')).toEqual({
        direction: 'WITHDRAWAL',
        compartmentId: undefined,
      })
    })

    it('does not offer to withdraw without piggy banks', async () => {
      const { wrapper } = await render(
        withInvoices([invoiceOf('A', '2026-12-07', 2000)], withoutPiggyBanks),
      )
      const alert = wrapper.find('[data-slot="shortfall-alert"]')

      expect(
        alert
          .findAll('button')
          .find((button) => button.text() === 'Resgatar')!
          .attributes('disabled'),
      ).toBeDefined()
    })
  })

  describe('the piggy banks', () => {
    it('lists them and opens the history of one in the new route', async () => {
      const { wrapper, router } = await render()

      expect(compartmentsApi.findAll).toHaveBeenCalledWith('w-1')
      expect(wrapper.find('[data-slot="compartments-card"]').text()).toContain('Reserva')

      await wrapper.find('[data-slot="compartment-row"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('balances.compartments.detail')
      expect(router.currentRoute.value.params).toEqual({ id: 'w-1', compartmentId: 'k-1' })
    })

    it('creates one from the dialog, tells it and reloads', async () => {
      vi.mocked(compartmentsApi.create).mockResolvedValue('k-2')
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Criar').trigger('click')
      wrapper
        .getComponent(CompartmentFormDialog)
        .vm.$emit('submit', { name: 'Viagem', type: 'RESERVE' })
      await flushPromises()

      expect(compartmentsApi.create).toHaveBeenCalled()
      expect(toast.success).toHaveBeenCalledWith('Cofrinho criado', {
        description: 'Viagem, em Conta corrente.',
        duration: 4000,
      })
      expect(walletBalancesApi.findById).toHaveBeenCalledTimes(2)
    })

    it('shows what the server refuses in the dialog and keeps it open', async () => {
      vi.mocked(compartmentsApi.create).mockRejectedValue(
        problem(409, {
          error: 'conflicting-properties',
          parameters: { 'compartment.name': 'Reserva' },
        }),
      )
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Criar').trigger('click')
      const dialog = wrapper.getComponent(CompartmentFormDialog)
      dialog.vm.$emit('submit', { name: 'Reserva', type: 'RESERVE' })
      await flushPromises()

      expect(dialog.props('fieldErrors')).toEqual({
        name: 'Já existe um cofrinho com o nome "Reserva" nesta carteira',
      })
      expect(dialog.props('messages')).toEqual([])
      expect(toast.success).not.toHaveBeenCalled()
    })

    it('tells when the goal was achieved, is overdue or has only a date', async () => {
      const goal: CompartmentView = {
        ...piggyBank,
        type: 'GOAL',
        balance: 1050,
        targetValue: 1800,
        targetDate: '2027-02-10',
        progress: 0.5833,
        monthlyAmount: 187.5,
      }
      vi.mocked(walletBalancesApi.findById).mockResolvedValue(wallet)
      vi.mocked(reconciliationsApi.findAll).mockResolvedValue(pageOf([]))
      vi.mocked(compartmentsApi.findAll).mockResolvedValue([
        { ...goal, id: 'a', name: 'Done', progress: 1.5, achieved: true, monthlyAmount: null },
        {
          ...goal,
          id: 'b',
          name: 'Late',
          overdue: true,
          targetDate: '2026-10-31',
          monthlyAmount: null,
        },
        { ...goal, id: 'c', name: 'Dated', targetValue: null, progress: null, monthlyAmount: null },
        { ...goal, id: 'd', name: 'Open', monthlyAmount: null, targetDate: null },
        { ...goal, id: 'e', name: 'Fresh', progress: null, monthlyAmount: null },
      ])

      const { wrapper } = await mountView(
        BalanceDetailView,
        'balances',
        { id: 'w-1' },
        {},
        undefined,
        extraRoutes,
      )

      const rows = wrapper.findAll('[data-slot="compartment-row"]')
      expect(rows[0]!.text()).toContain('150% de 1.800,00')
      expect(rows[0]!.text()).toContain('Alcançado')
      expect(rows[0]!.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('100')
      expect(rows[1]!.text()).toContain('Prazo vencido em 31/10/2026')
      expect(rows[2]!.text()).toContain('Até 10/02/2027')
      expect(rows[2]!.find('[role="progressbar"]').exists()).toBe(false)
      expect(rows[3]!.text()).toContain('58% de 1.800,00')
      expect(rows[3]!.text()).not.toContain('por mês')
      expect(rows[4]!.text()).toContain('0% de 1.800,00')
    })

    it('closes the form and the delete dialog', async () => {
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Criar').trigger('click')
      wrapper.getComponent(CompartmentFormDialog).vm.$emit('close')
      await wrapper
        .find('button[aria-label="Mais ações de Reserva"]')
        .trigger('keydown', { key: 'Enter' })
      await flushPromises()
      ;[...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => item.textContent?.trim() === 'Excluir')!
        .click()
      await flushPromises()
      expect(wrapper.getComponent(DeleteCompartmentDialog).props('compartment')?.id).toBe('k-1')
      wrapper.getComponent(DeleteCompartmentDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(CompartmentFormDialog).props('open')).toBe(false)
      expect(wrapper.getComponent(DeleteCompartmentDialog).props('compartment')).toBeNull()
    })

    it('edits and deletes one and reloads', async () => {
      vi.mocked(compartmentsApi.update).mockResolvedValue(piggyBank)
      vi.mocked(compartmentsApi.remove).mockResolvedValue(undefined)
      const { wrapper } = await render()
      const menu = async (label: string) => {
        await wrapper
          .find('button[aria-label="Mais ações de Reserva"]')
          .trigger('keydown', { key: 'Enter' })
        await flushPromises()
        ;[...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
          .find((item) => item.textContent?.trim() === label)!
          .click()
        await flushPromises()
      }

      await menu('Editar')
      wrapper
        .getComponent(CompartmentFormDialog)
        .vm.$emit('submit', { name: 'Reserva 2', type: 'RESERVE' })
      await flushPromises()
      expect(compartmentsApi.update).toHaveBeenCalled()

      await menu('Excluir')
      wrapper.getComponent(DeleteCompartmentDialog).vm.$emit('confirm')
      await flushPromises()
      expect(compartmentsApi.remove).toHaveBeenCalledWith('w-1', 'k-1')

      expect(walletBalancesApi.findById).toHaveBeenCalledTimes(3)
    })

    it('saves and withdraws, and asks to withdraw everything when deleting one with balance', async () => {
      vi.mocked(compartmentsApi.move).mockResolvedValue({} as never)
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Guardar').trigger('click')
      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')?.direction).toBe(
        'DEPOSIT',
      )
      wrapper.getComponent(CompartmentMovementDialog).vm.$emit('close')

      await buttonWithText(wrapper, 'Resgatar').trigger('click')
      wrapper
        .getComponent(CompartmentMovementDialog)
        .vm.$emit('move', 'k-1', { direction: 'WITHDRAWAL', value: 10, note: null })
      await flushPromises()
      expect(toast.success).toHaveBeenCalledWith('Resgatado de Reserva', {
        description: '10,00 voltaram para o saldo livre de Conta corrente.',
        duration: 4000,
      })

      wrapper.getComponent(DeleteCompartmentDialog).vm.$emit('withdrawAll')
      await flushPromises()
      expect(wrapper.getComponent(CompartmentMovementDialog).props('freeBalance')).toBe(1248.3)
    })

    it('confirms nothing when there is no piggy bank to delete', async () => {
      const { wrapper } = await render()

      wrapper.getComponent(DeleteCompartmentDialog).vm.$emit('confirm')
      await flushPromises()

      expect(compartmentsApi.remove).not.toHaveBeenCalled()
    })

    it('does nothing when asked to withdraw everything without a piggy bank', async () => {
      const { wrapper } = await render()

      wrapper.getComponent(DeleteCompartmentDialog).vm.$emit('withdrawAll')
      await flushPromises()

      expect(wrapper.getComponent(CompartmentMovementDialog).props('request')).toBeNull()
    })

    it('shows the refusal of a withdrawal under the value field and keeps the dialog open', async () => {
      vi.mocked(compartmentsApi.move).mockRejectedValue(
        problem(400, { error: 'insufficient-compartment-balance', parameters: { balance: 6400 } }),
      )
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Resgatar').trigger('click')
      const dialog = wrapper.getComponent(CompartmentMovementDialog)
      dialog.vm.$emit('move', 'k-1', { direction: 'WITHDRAWAL', value: 9000, note: null })
      await flushPromises()

      expect(dialog.props('fieldErrors').value).toMatch(
        /passa do saldo do cofrinho, que é R\$\s?6\.400,00/,
      )
      expect(dialog.props('request')).not.toBeNull()
    })

    it('still moves when the piggy bank is not in the list anymore', async () => {
      vi.mocked(compartmentsApi.move).mockResolvedValue({} as never)
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Resgatar').trigger('click')
      wrapper
        .getComponent(CompartmentMovementDialog)
        .vm.$emit('move', 'gone', { direction: 'WITHDRAWAL', value: 1, note: null })
      await flushPromises()

      expect(toast.success).toHaveBeenCalledTimes(1)
    })

    it('freezes the actions of an inactive wallet', async () => {
      const { wrapper } = await render({ ...wallet, active: false })

      for (const label of ['Guardar', 'Resgatar', 'Criar']) {
        expect(buttonWithText(wrapper, label).attributes('disabled')).toBeDefined()
      }
    })
  })

  describe('the reconciliation', () => {
    it('reconciles from the dialog and reloads the wallet and the history', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 1 },
      } as never)
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      expect(dialog.props('wallet')).toEqual({
        id: 'w-1',
        name: 'Conta corrente',
        personal: false,
        balance: 7648.3,
        freeBalance: 1248.3,
        compartments: [],
      })

      const form = { informedBalance: 7649.3, shownBalance: 7648.3, reason: 'Centavos' }
      dialog.vm.$emit('reconcile', dialog.props('wallet'), form)
      await flushPromises()

      expect(reconciliationsApi.reconcile).toHaveBeenCalledWith('w-1', form)
      expect(toast.success).toHaveBeenCalledWith('Carteira conciliada', {
        description: 'Ajuste de crédito de 1,00 em Conta corrente. Não entra no resultado.',
        duration: 4000,
      })
      expect(dialog.props('wallet')).toBeNull()
      expect(walletBalancesApi.findById).toHaveBeenCalledTimes(2)
      expect(historyCalls()).toHaveLength(2)
    })

    it('keeps the dialog open and shows the error inside it when the reconciliation fails', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockRejectedValue(
        problem(400, { error: 'inactive-wallet' }),
      )
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 7649.3,
        shownBalance: 7648.3,
        reason: 'Centavos',
      })
      await flushPromises()

      expect(dialog.props('wallet')).not.toBeNull()
      expect(dialog.props('messages')).toHaveLength(1)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    })

    it('keeps the dialog open with the new balance when the balance changed meanwhile', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockRejectedValue(
        problem(409, {
          error: 'reconciliation-balance-changed',
          parameters: { currentBalance: 5948.16, difference: 48.5 },
        }),
      )
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 5996.66,
        shownBalance: 7648.3,
        reason: 'Centavos',
      })
      await flushPromises()

      expect(dialog.props('wallet')).toMatchObject({ id: 'w-1', balance: 5948.16 })
      expect(dialog.props('balanceChange')).toEqual({
        balance: 5948.16,
        difference: 48.5,
        freeBalance: 5948.16,
        compartments: [],
      })
      expect(dialog.props('messages')).toHaveLength(0)
      expect(toast.success).not.toHaveBeenCalled()
    })

    it('does not open the dialog when the balances of the wallet fail to load', async () => {
      vi.mocked(reconciliationsApi.findBalance).mockRejectedValue(problem(500))
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()

      expect(wrapper.getComponent(ReconcileDialog).props('wallet')).toBeNull()
    })

    it('closes the dialog without reconciling', async () => {
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      wrapper.getComponent(ReconcileDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(ReconcileDialog).props('wallet')).toBeNull()
    })
  })

  describe('the history', () => {
    it('lists the first page, with the way to each adjustment', async () => {
      const { wrapper } = await render()

      expect(historyCalls()).toEqual([['w-1', { page: 0, size: 25 }]])
      expect(reconciliationsApi.findPosition).not.toHaveBeenCalled()
      const rows = wrapper.findAll('[data-slot="reconciliation-history"] tbody tr')
      expect(rows.map((row) => row.findAll('td')[4]!.text())).toEqual(['Motivo 2', 'Motivo 1'])
      expect(rows[1]!.find('a').attributes('href')).toBe('/statement/w-1/e-1/detail')
    })

    it('shows the empty state, which opens the dialog of an active wallet', async () => {
      const { wrapper } = await render(wallet, undefined, [])

      const empty = wrapper.find('[data-slot="reconciliation-history"] [data-state="empty"]')
      expect(empty.text()).toContain('Nenhuma conciliação ainda')
      await empty.find('button').trigger('click')
      await flushPromises()

      expect(wrapper.getComponent(ReconcileDialog).props('wallet')).toMatchObject({ id: 'w-1' })
    })

    it('does not offer to reconcile an inactive wallet from the empty state', async () => {
      const { wrapper } = await render({ ...wallet, active: false }, undefined, [])

      expect(
        wrapper
          .find('[data-slot="reconciliation-history"] [data-state="empty"]')
          .find('button')
          .exists(),
      ).toBe(false)
    })

    it('reads the page and the size from the URL', async () => {
      await render(
        wallet,
        '/balances/w-1/detail?reconciliationsPage=3&reconciliationsSize=50',
        history,
        100,
      )

      expect(historyCalls()).toEqual([['w-1', { page: 2, size: 50 }]])
    })

    it('puts the page in the URL, and follows it when it changes from the outside', async () => {
      const { wrapper, router } = await render(wallet, undefined, history, 100)

      wrapper
        .getComponent(ReconciliationHistory)
        .vm.$emit('pageChanged', { currentPage: 1, pageSize: 25 })
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/balances/w-1/detail?reconciliationsPage=2')

      await router.push('/balances/w-1/detail?reconciliationsPage=3')
      await flushPromises()
      expect(historyCalls().slice(-1)[0]).toEqual(['w-1', { page: 2, size: 25 }])
    })

    it('opens the page of the reconciliation that the link points to', async () => {
      vi.mocked(reconciliationsApi.findPosition).mockResolvedValue({ position: 27 })

      const { wrapper } = await render(
        wallet,
        '/balances/w-1/detail?reconciliation=r-1',
        history,
        40,
      )

      expect(reconciliationsApi.findPosition).toHaveBeenCalledWith('w-1', 'r-1')
      expect(historyCalls().slice(-1)[0]).toEqual(['w-1', { page: 1, size: 25 }])
      expect(wrapper.find('#reconciliation-r-1').exists()).toBe(true)
    })

    it('shows the first page with no highlight when the reconciliation is not of the wallet', async () => {
      vi.mocked(reconciliationsApi.findPosition).mockRejectedValue(problem(404))

      const { wrapper, router } = await render(wallet, '/balances/w-1/detail?reconciliation=r-9')

      expect(historyCalls()).toEqual([['w-1', { page: 0, size: 25 }]])
      expect(wrapper.find('tbody [data-picked]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
      expect(router.currentRoute.value.fullPath).toBe('/balances/w-1/detail')
    })

    it('shows the error in the card when the position cannot be read', async () => {
      vi.mocked(reconciliationsApi.findPosition).mockRejectedValue(problem(500))

      const { wrapper } = await render(wallet, '/balances/w-1/detail?reconciliation=r-1')

      expect(
        wrapper.find('[data-slot="reconciliation-history"] [data-state="error"]').exists(),
      ).toBe(true)
    })

    it('shows the server error when the history cannot be loaded', async () => {
      vi.mocked(walletBalancesApi.findById).mockResolvedValue(wallet)
      vi.mocked(compartmentsApi.findAll).mockResolvedValue([piggyBank])
      vi.mocked(reconciliationsApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(
        BalanceDetailView,
        'balances',
        { id: 'w-1' },
        {},
        undefined,
        extraRoutes,
      )

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
      expect(
        wrapper.find('[data-slot="reconciliation-history"] [data-state="error"]').text(),
      ).toContain('Tentar de novo')
      expect(wrapper.find('[data-slot="reconciliation-history"] table').exists()).toBe(false)
    })

    it('loads the history again from the retry of its error', async () => {
      vi.mocked(walletBalancesApi.findById).mockResolvedValue(wallet)
      vi.mocked(compartmentsApi.findAll).mockResolvedValue([piggyBank])
      vi.mocked(reconciliationsApi.findAll).mockRejectedValueOnce(problem(500))
      vi.mocked(reconciliationsApi.findAll).mockResolvedValue(pageOf(history, 2))

      const { wrapper } = await mountView(
        BalanceDetailView,
        'balances',
        { id: 'w-1' },
        {},
        undefined,
        extraRoutes,
      )
      await wrapper
        .find('[data-slot="reconciliation-history"] [data-state="error"] button')
        .trigger('click')
      await flushPromises()

      expect(wrapper.findAll('[data-slot="reconciliation-history"] tbody tr')).toHaveLength(2)
    })
  })
})
