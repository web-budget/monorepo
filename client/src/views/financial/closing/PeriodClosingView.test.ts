import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import {
  financialCardsApi,
  financialClassificationsApi,
  financialCostCentersApi,
} from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import { movementsApi } from '@/api/movements'
import { periodResultsApi } from '@/api/periodResults'
import { walletBalancesApi } from '@/api/walletBalances'
import ItemsTableFooter from '@/components/listing/ItemsTableFooter.vue'
import BatchPaymentDialog from '@/components/movements/BatchPaymentDialog.vue'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import ClosePeriodDialog from '@/components/periods/ClosePeriodDialog.vue'
import MoveMovementDialog from '@/components/periods/MoveMovementDialog.vue'
import {
  buttonWithText,
  crudTestRoutes,
  pageOf,
  problem,
  settle,
  useCompactViewport,
} from '@/test/crud'
import { deferred } from '@/test/deferred'
import { createTestPlugins } from '@/test/mounting'
import { isHandled } from '@/utils/handledErrors'
import type {
  ClosingSummaryView,
  ClosingInvoiceView,
  FinancialPeriodListView,
  MovementListView,
} from '@/types'
import PeriodClosingView from '@/views/financial/closing/PeriodClosingView.vue'

vi.mock('@/api/financialLookups')
vi.mock('@/api/financialPeriods')
vi.mock('@/api/invoices')
vi.mock('@/api/movements')
vi.mock('@/api/periodResults')
vi.mock('@/api/walletBalances')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const periods = [
  {
    id: 'p-11',
    name: 'Novembro',
    startingAt: '2026-11-01',
    endingAt: '2026-11-30',
    status: 'OPEN',
    expired: false,
    reopenable: false,
  },
  {
    id: 'p-10',
    name: 'Outubro',
    startingAt: '2026-10-01',
    endingAt: '2026-10-31',
    status: 'OPEN',
    expired: true,
    reopenable: false,
  },
  {
    id: 'p-09',
    name: 'Setembro',
    startingAt: '2026-09-01',
    endingAt: '2026-09-30',
    status: 'CLOSED',
    expired: false,
    reopenable: false,
  },
] as FinancialPeriodListView[]

const november = { id: 'p-11', name: 'Novembro', startingAt: '2026-11-01', endingAt: '2026-11-30' }
const october = { id: 'p-10', name: 'Outubro', status: 'OPEN', expired: true } as const

function invoiceOf(
  id: string,
  name: string,
  status: ClosingInvoiceView['status'],
  value: number,
  purchaseCount: number,
): ClosingInvoiceView {
  return {
    id,
    card: { id: `k-${id}`, name, lastFourDigits: `000${id.slice(-1)}` },
    status,
    value,
    purchaseCount,
  }
}

const blocking = invoiceOf('i-1', 'Visa', 'OPEN', 300, 2)
const empty = invoiceOf('i-2', 'Elo', 'OPEN', 0, 0)
const payment = invoiceOf('i-3', 'Master', 'CLOSED', 50, 1)
const paid = invoiceOf('i-4', 'Nubank', 'PAID', 80, 1)

const blocked: ClosingSummaryView = {
  openMovements: { count: 2, income: 0, expense: 150 },
  invoices: [blocking, empty, payment, paid],
  openInvoices: [blocking],
  emptyInvoices: [empty],
  nextOpenPeriod: november,
  targetPeriods: [november],
  canClose: false,
}

const ready: ClosingSummaryView = {
  openMovements: { count: 0, income: 0, expense: 0 },
  invoices: [],
  openInvoices: [],
  emptyInvoices: [],
  nextOpenPeriod: november,
  targetPeriods: [november],
  canClose: true,
}

const movements = [
  {
    id: 'm-1',
    name: 'Conta de luz',
    type: 'EXPENSE',
    value: 100,
    dueDate: '2026-10-20',
    overdue: true,
    invoicePayment: false,
    financialPeriod: october,
  },
  {
    id: 'm-2',
    name: 'Fatura Master',
    type: 'EXPENSE',
    value: 50,
    dueDate: '2026-10-31',
    overdue: false,
    invoicePayment: true,
    financialPeriod: october,
  },
  {
    id: 'm-3',
    name: 'Freela',
    type: 'INCOME',
    value: 200,
    dueDate: '2026-10-25',
    overdue: false,
    invoicePayment: false,
    financialPeriod: october,
  },
] as MovementListView[]

function serve(
  summary: ClosingSummaryView = blocked,
  options: {
    pendencies?: MovementListView[]
    list?: typeof periods
    totals?: { revenues: number; expenses: number; result: number; accumulated: number }
    laterPeriodResult?: number
    periodsAnswer?: ReturnType<typeof financialPeriodsApi.findAll>
  } = {},
) {
  const totals = options.totals ?? { revenues: 1000, expenses: 400, result: 600, accumulated: 2000 }
  vi.mocked(financialPeriodsApi.findAll).mockReturnValue(
    options.periodsAnswer ?? Promise.resolve(pageOf(options.list ?? periods)),
  )
  vi.mocked(financialCostCentersApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(financialClassificationsApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(financialPeriodsApi.findClosing).mockResolvedValue(summary)
  vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({
    revenues: totals.revenues,
    expenses: totals.expenses,
    result: totals.result,
    recorded: false,
    toPay: 0,
    overdueExpenses: 0,
    paidOnCard: 0,
  })
  vi.mocked(periodResultsApi.findAccumulated).mockResolvedValue({
    recorded: totals.accumulated - totals.result,
    provisional: totals.result + (options.laterPeriodResult ?? 0),
    accumulated: totals.accumulated + (options.laterPeriodResult ?? 0),
    provisionalPeriods: [
      {
        financialPeriod: {
          id: 'p-10',
          name: 'Outubro',
          startingAt: '2026-10-01',
          endingAt: '2026-10-31',
        },
        result: totals.result,
      },
      ...(options.laterPeriodResult === undefined
        ? []
        : [{ financialPeriod: november, result: options.laterPeriodResult }]),
    ],
  })
  vi.mocked(movementsApi.findAll).mockResolvedValue(pageOf(options.pendencies ?? movements))
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
    pageOf([{ id: 'w-1', name: 'Conta' }] as never[]),
  )
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(financialCardsApi.findById).mockResolvedValue({
    id: 'k-1',
    invoicePaymentDay: 10,
    wallet: { id: 'w-1', name: 'Conta' },
  } as never)
}

async function render(
  location = '/financial/closing',
  summary: ClosingSummaryView = blocked,
  options: Parameters<typeof serve>[1] = {},
) {
  serve(summary, options)
  const { router, plugins } = createTestPlugins({
    routes: [
      ...crudTestRoutes('financial-periods'),
      { path: '/financial/closing', name: 'closing', component: PeriodClosingView },
      {
        path: '/financial/movements/:id/detail',
        name: 'movements.detail',
        component: PeriodClosingView,
      },
    ],
    stubActions: false,
    initialState: {},
  })
  await router.push(location)
  const wrapper = mount(PeriodClosingView, { attachTo: document.body, global: { plugins } })
  await settle()
  return { wrapper, router }
}

type Wrapper = Awaited<ReturnType<typeof render>>['wrapper']

function dialogError() {
  return (
    document.body.querySelector('[role="dialog"] [data-slot="server-error"]')?.textContent ?? ''
  )
}

function dialogButton(label: string) {
  const button = [
    ...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
  ].find((candidate) => candidate.textContent?.trim() === label)
  if (!button) {
    throw new Error(`no dialog button "${label}"`)
  }
  return button
}

function rowOf(wrapper: Wrapper, text: string) {
  return wrapper.findAll('tbody tr').find((row) => row.text().includes(text))!
}

describe('PeriodClosingView', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens on the oldest expired period, with its status, and keeps it in the URL', async () => {
    const { wrapper, router } = await render()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'Resolva as pendências e grave o resultado.',
    )
    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Aberto · expirado',
    )
    expect(router.currentRoute.value.query.period).toBe('p-10')
    expect(financialPeriodsApi.findClosing).toHaveBeenCalledWith('p-10')
    expect(financialPeriodsApi.findResult).toHaveBeenCalledWith('p-10')
  })

  it('keeps the closing of the selected period when the answer of another arrives late', async () => {
    const { wrapper, router } = await render()
    const late = deferred<ClosingSummaryView>()
    vi.mocked(financialPeriodsApi.findClosing).mockImplementation((id) =>
      id === 'p-11' ? late.promise : Promise.resolve(blocked),
    )

    await router.push('/financial/closing?period=p-11')
    await settle()
    await router.push('/financial/closing?period=p-10')
    await settle()
    late.resolve(ready)
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
    expect(wrapper.text()).toContain('Fatura Master')
    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeDefined()
  })

  it.each([
    ['fails', () => Promise.reject(problem(500))],
    ['has not answered', () => new Promise<ClosingSummaryView>(() => undefined)],
  ])('shows and closes nothing of the previous period while the next one %s', async (_, answer) => {
    const { wrapper, router } = await render('/financial/closing', ready)
    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeUndefined()
    vi.mocked(financialPeriodsApi.findClosing).mockImplementation(answer)

    await router.push('/financial/closing?period=p-11')
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')
    expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(movements[0]!.name)
    expect(wrapper.text()).not.toContain('Master')
    expect(wrapper.findAll('[data-slot="checklist"] li')).toHaveLength(0)
    expect(wrapper.find('[data-slot="resolved"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="no-invoices"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Nenhuma pendência')
    const close = wrapper.findAll('button').filter((button) => button.text() === 'Fechar Novembro')
    expect(close.every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('shows the invoices block loading while the period has not answered', async () => {
    const { wrapper, router } = await render('/financial/closing', ready)
    vi.mocked(financialPeriodsApi.findClosing).mockImplementation(
      () => new Promise<ClosingSummaryView>(() => undefined),
    )

    await router.push('/financial/closing?period=p-11')
    await settle()

    expect(wrapper.find('[data-slot="invoices-loading"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="pendencies"]').text()).not.toContain(
      'Nenhum registro encontrado',
    )
  })

  it('keeps the retry of the chosen period when the one left behind answers after it', async () => {
    const third = { ...periods[0]!, id: 'p-12', name: 'Dezembro', startingAt: '2026-12-01' }
    const { wrapper, router } = await render('/financial/closing', ready, {
      list: [third, ...periods],
    })
    const late = deferred<ClosingSummaryView>()
    vi.mocked(financialPeriodsApi.findClosing).mockImplementation(() => late.promise)
    await router.push('/financial/closing?period=p-11')
    await settle()

    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValue(problem(500))
    await router.push('/financial/closing?period=p-12')
    await settle()
    late.resolve(ready)
    await settle()

    expect(buttonWithText(wrapper, 'Tentar de novo').exists()).toBe(true)
    expect(wrapper.find('[data-slot="checklist"]').exists()).toBe(false)
  })

  type Rendered = Awaited<ReturnType<typeof render>>

  async function payWhileTheClosingFails({ wrapper }: Rendered) {
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValueOnce(problem(500))
    await buttonWithText(wrapper, 'Pagar').trigger('click')
    const dialog = wrapper.getComponent(PayMovementDialog)
    dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
    await settle()
  }

  async function comeBackWhileTheClosingFails({ router }: Rendered) {
    vi.mocked(financialPeriodsApi.findClosing)
      .mockRejectedValueOnce(problem(500))
      .mockRejectedValueOnce(problem(500))
    await router.push('/financial/closing?period=p-11')
    await settle()
    await router.push('/financial/closing?period=p-10')
    await settle()
  }

  it.each([
    ['the reading after a payment fails', payWhileTheClosingFails],
    ['coming back to a period that cannot be read again', comeBackWhileTheClosingFails],
  ])('shows and closes nothing when %s', async (_, loseTheReading) => {
    const rendered = await render('/financial/closing', ready)
    const { wrapper } = rendered

    await loseTheReading(rendered)

    for (const slot of ['summary', 'pendencies', 'invoices', 'checklist']) {
      expect(wrapper.find(`[data-slot="${slot}"]`).exists()).toBe(false)
    }
    expect(wrapper.text()).not.toContain('Fechar Outubro')

    await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
    await settle()

    expect(wrapper.find('[data-slot="pendencies"]').text()).toContain(movements[0]!.name)
    expect(wrapper.findAll('[data-slot="checklist"] li')).toHaveLength(3)
    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeUndefined()
  })

  it('drops the move dialog and the selection opened while a reading that fails was running', async () => {
    const { wrapper } = await render('/financial/closing', ready)
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    const reading = deferred<ClosingSummaryView>()
    vi.mocked(financialPeriodsApi.findClosing).mockImplementationOnce(() => reading.promise)

    await buttonWithText(wrapper, 'Pagar').trigger('click')
    const dialog = wrapper.getComponent(PayMovementDialog)
    dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
    await settle()
    await wrapper.get('[data-slot="pendencies"] tbody [role="checkbox"]').trigger('click')
    await buttonWithText(wrapper, 'Mover').trigger('click')
    reading.reject(problem(500))
    await settle()

    expect(wrapper.getComponent(MoveMovementDialog).props('movement')).toBeNull()
    expect(wrapper.findComponent({ name: 'SelectionBar' }).exists()).toBe(false)
  })

  it('drops the closing and batch dialogs left open when a reading fails', async () => {
    const { wrapper } = await render('/financial/closing', ready)
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValueOnce(problem(500))
    await wrapper.get('[data-slot="pendencies"] tbody [role="checkbox"]').trigger('click')
    wrapper.getComponent({ name: 'SelectionBar' }).vm.$emit('pay')
    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await settle()
    const batch = wrapper.getComponent(BatchPaymentDialog)
    const closing = wrapper.getComponent(ClosePeriodDialog)
    expect([batch.props('open'), closing.props('open')]).toEqual([true, true])

    await buttonWithText(wrapper, 'Pagar').trigger('click')
    const dialog = wrapper.getComponent(PayMovementDialog)
    dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
    await settle()

    expect([batch.props('open'), closing.props('open')]).toEqual([false, false])
  })

  it('drops the closing dialog when another period is chosen', async () => {
    const { wrapper, router } = await render('/financial/closing', ready)
    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await settle()

    await router.push('/financial/closing?period=p-11')
    await settle()

    expect(wrapper.getComponent(ClosePeriodDialog).props('open')).toBe(false)
  })

  it('opens on the period of the URL, and on the default when it is not open', async () => {
    const requested = await render('/financial/closing?period=p-11')
    expect(requested.wrapper.find('h1').text()).toBe('Fechamento de Novembro')

    const unknown = await render('/financial/closing?period=p-09')
    expect(unknown.wrapper.find('h1').text()).toBe('Fechamento de Outubro')
  })

  it('opens on the oldest open period when nothing has expired', async () => {
    const { wrapper } = await render('/financial/closing', blocked, {
      list: periods.map((period) => ({ ...period, expired: false })),
    })

    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
  })

  it('shows the paid revenues and expenses, the result and the accumulated', async () => {
    const { wrapper } = await render()

    const summary = wrapper.find('[data-slot="summary"]').text()
    expect(summary).not.toContain('Resumo do período')
    expect(summary).toContain('Receitas pagas')
    expect(summary).toMatch(/Receitas pagasR\$\s1\.000,00/)
    expect(summary).toMatch(/Despesas pagasR\$\s400,00/)
    expect(summary).toMatch(/ResultadoR\$\s600,00/)
    expect(summary).toMatch(/AcumuladoR\$\s2\.000,00/)
    expect(summary).not.toMatch(/[+−]R\$/)
    expect(summary).toContain('Anteriores + atual')
    expect(summary).not.toContain('Só o que foi recebido')
    expect(summary).not.toContain('Inclui pagamentos de fatura pagos')
  })

  it('leaves out of the accumulated the open periods that start after the one being closed', async () => {
    const { wrapper } = await render('/financial/closing', blocked, { laterPeriodResult: 5300 })

    expect(wrapper.find('[data-slot="summary"]').text()).toMatch(/AcumuladoR\$\s2\.000,00/)
  })

  it('signs only a negative result and accumulated, painting revenues and expenses by tone', async () => {
    const { wrapper } = await render('/financial/closing', blocked, {
      totals: { revenues: 0, expenses: 0, result: -400, accumulated: -400 },
    })

    const cards = wrapper.find('[data-slot="summary"]').findAll('[data-slot="currency"]')
    expect(cards.map((card) => card.text().split(String.fromCharCode(160)).join(' '))).toEqual([
      'R$ 0,00',
      'R$ 0,00',
      '−R$ 400,00',
      '−R$ 400,00',
    ])
    expect(
      cards.map((card) =>
        card.classes().filter((name) => name.startsWith('text-income') || name === 'text-expense'),
      ),
    ).toEqual([['text-income'], ['text-expense'], ['text-expense'], ['text-expense']])
  })

  it('leaves a zero or positive result and accumulated unsigned and in the default color', async () => {
    const { wrapper } = await render('/financial/closing', blocked, {
      totals: { revenues: 100, expenses: 100, result: 0, accumulated: 50 },
    })

    const cards = wrapper.find('[data-slot="summary"]').findAll('[data-slot="currency"]')
    expect(cards.map((card) => card.text().split(String.fromCharCode(160)).join(' '))).toEqual([
      'R$ 100,00',
      'R$ 100,00',
      'R$ 0,00',
      'R$ 50,00',
    ])
    expect(cards.slice(2).map((card) => card.attributes('data-direction'))).toEqual([
      undefined,
      undefined,
    ])
  })

  it('gives the pendencies and invoices cards a title and no description', async () => {
    const { wrapper } = await render()

    for (const slot of ['pendencies', 'invoices']) {
      const header = wrapper.get(`[data-slot="${slot}"] [data-slot="section-card-header"]`)
      expect(header.find('h2').exists()).toBe(true)
      expect(header.find('p').exists()).toBe(false)
    }
  })

  it('lists the pending items, marking the overdue and the invoice payment', async () => {
    const { wrapper } = await render()

    const rows = wrapper.find('[data-slot="pendencies"]').findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.attributes('data-state'))).toEqual([
      'selected',
      'selected',
      'selected',
    ])
    expect(rows[0]!.text()).toContain('Vencido há 32 dias')
    expect(rows[0]!.find('[data-slot="overdue"] svg').exists()).toBe(true)
    expect(rows[0]!.text()).toContain('20/10/2026')
    expect(rows[0]!.text()).toContain('100,00')
    expect(rows[0]!.text()).not.toMatch(/[+−]/)
    expect(rows[0]!.find('[data-slot="currency"]').classes()).toContain('text-expense')
    expect(rows[0]!.text()).not.toContain('R$')
    expect(rows[0]!.text()).not.toContain('fatura')
    expect(rows[1]!.text()).toContain('fatura')
    expect(rows[1]!.text()).not.toContain('vencido')
    expect(rows[2]!.text()).toContain('Receber')
    expect(rows[2]!.text()).toContain('200,00')
    expect(rows[2]!.text()).not.toMatch(/[+−]/)
    expect(rows[2]!.find('[data-slot="currency"]').classes()).toContain('text-income')
    expect(movementsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ statuses: ['OPEN'], financialPeriods: ['p-10'] }),
    )
  })

  it('keeps the two action buttons on one line, sized by both pay labels', async () => {
    const { wrapper } = await render()

    const rows = wrapper.find('[data-slot="pendencies"]').findAll('tbody tr')
    for (const row of rows) {
      const group = row.find('td:last-child > span')
      expect(group.classes()).toEqual(expect.arrayContaining(['grid', 'grid-cols-2', 'w-max']))
      expect(group.classes()).not.toContain('flex-wrap')
      expect(group.findAll('button')).toHaveLength(2)
      const sizer = group.find('button [data-pay]')
      expect(sizer.attributes('data-pay')).toBe('Pagar')
      expect(sizer.attributes('data-receive')).toBe('Receber')
    }
    expect(rows[0]!.find('button [data-pay]').text()).toBe('Pagar')
    expect(rows[2]!.find('button [data-pay]').text()).toBe('Receber')
  })

  it('splits the action line of a card for small screens in two equal halves', async () => {
    useCompactViewport(true)
    const { wrapper } = await render()

    const card = wrapper.find(
      '[data-slot="pendencies"] [data-layout="compact"] > div.cursor-pointer',
    )
    const group = card.findAll('button:not([role="checkbox"])')[0]!.element.parentElement!
    expect(group.classList.contains('grid-cols-2')).toBe(true)
    expect(group.classList.contains('w-full')).toBe(true)
    expect(group.classList.contains('w-max')).toBe(false)
    expect(group.classList.contains('ml-auto')).toBe(false)
    expect(group.querySelectorAll('button')).toHaveLength(2)
  })

  it('counts the pending items and says whether there are some left', async () => {
    const { wrapper } = await render()
    expect(wrapper.find('[data-slot="remaining"]').text()).toBe('3 restantes')
    expect(wrapper.find('[data-slot="resolved"]').exists()).toBe(false)

    const single = await render('/financial/closing', blocked, { pendencies: [movements[0]!] })
    expect(single.wrapper.find('[data-slot="remaining"]').text()).toBe('1 restante')

    const none = await render('/financial/closing', ready, { pendencies: [] })
    expect(none.wrapper.find('[data-slot="remaining"]').exists()).toBe(false)
    expect(none.wrapper.find('[data-slot="resolved"]').text()).toBe('Resolvidas')
  })

  it('opens the movement from the row and from the name, without opening it from the buttons', async () => {
    const { wrapper, router } = await render()

    await wrapper.find('[data-slot="pendencies"] tbody tr a').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/financial/movements/m-1/detail')

    await router.push('/financial/closing')
    await rowOf(wrapper, 'Fatura Master').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/financial/movements/m-2/detail')

    await router.push('/financial/closing')
    await buttonWithText(wrapper, 'Pagar').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('closing')
  })

  it('shows each pending item as a card for small screens', async () => {
    useCompactViewport(true)
    const { wrapper, router } = await render()

    const cards = wrapper.findAll(
      '[data-slot="pendencies"] [data-layout="compact"] > div.cursor-pointer',
    )
    expect(cards).toHaveLength(3)
    expect(cards[0]!.text()).toContain('Vence em')
    expect(cards[0]!.text()).toContain('20/10/2026')
    expect(cards[0]!.text()).toContain('Vencido há 32 dias')
    expect(cards[0]!.find('[data-slot="overdue"] svg').exists()).toBe(true)
    expect(cards[0]!.text()).toContain('100,00')
    expect(cards[0]!.text()).not.toMatch(/[+−]/)
    expect(cards[0]!.find('[data-slot="currency"]').classes()).toContain('text-expense')
    expect(cards[1]!.text()).toContain('fatura')
    expect(cards[1]!.text()).not.toContain('Vencido')
    expect(cards[2]!.text()).toContain('Receber')

    const buttons = cards[0]!.findAll('button:not([role="checkbox"])')
    await buttons[0]!.trigger('click')
    expect(wrapper.getComponent(PayMovementDialog).props('movement')).toMatchObject({ id: 'm-1' })
    await buttons[1]!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Mover “Conta de luz”')

    await cards[2]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/financial/movements/m-3/detail')
  })

  it('says what blocks the closing and keeps the button off', async () => {
    const { wrapper } = await render()

    const checklist = wrapper.find('[data-slot="checklist"]')
    expect(checklist.findAll('li').map((item) => item.attributes('data-done'))).toEqual([
      'false',
      'false',
      'true',
    ])
    expect(checklist.text()).toContain('Para fechar')
    expect(checklist.text()).toContain('Pendências resolvidas')
    expect(checklist.text()).toContain('3 faltam pagar ou mover')
    expect(checklist.text()).toContain('Faturas resolvidas')
    expect(checklist.text()).toContain('1 fatura com lançamento ainda aberta')
    expect(checklist.text()).toContain('Período seguinte aberto')
    expect(checklist.text()).toContain('Novembro')
    expect(checklist.text()).not.toContain('Não há: pague tudo ou crie um')
    expect(checklist.text()).not.toContain('Não é preciso: nada a mover')
    expect(checklist.text()).not.toContain('Resolva os itens acima.')
    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeDefined()
  })

  it('uses the plural for several blocking invoices and for a single pending item', async () => {
    const second = invoiceOf('i-5', 'Outro', 'OPEN', 10, 1)
    const { wrapper } = await render(
      '/financial/closing',
      { ...blocked, invoices: [blocking, second], openInvoices: [blocking, second] },
      { pendencies: [movements[0]!] },
    )

    const checklist = wrapper.find('[data-slot="checklist"]').text()
    expect(checklist).toContain('1 falta pagar ou mover')
    expect(checklist).toContain('2 faturas com lançamento ainda abertas')
  })

  it('names only the month on the closing button', async () => {
    const { wrapper } = await render('/financial/closing', ready, {
      pendencies: [],
      list: periods.map((period) => ({ ...period, name: `${period.name} de 2026` })),
    })

    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro de 2026')
    expect(wrapper.find('[data-slot="checklist"]').text()).not.toContain('Tudo certo.')
    expect(wrapper.find('[data-slot="checklist"]').text()).toContain('Nada em aberto')
    expect(wrapper.find('[data-slot="checklist"]').text()).toContain('Nenhuma fatura bloqueia')
  })

  it('describes each invoice and offers closing only the one that blocks', async () => {
    const { wrapper } = await render()

    const items = wrapper.find('[data-slot="invoices"]').findAll('li')
    expect(
      items.map(
        (item) => item.attributes('data-note') ?? item.find('[data-note]').attributes('data-note'),
      ),
    ).toEqual(['blocking', 'empty', 'payment', 'paid'])
    expect(items[0]!.text()).toContain('Visa ••0001')
    expect(items[0]!.text()).toContain('2 compras · Aberta')
    expect(items[0]!.text()).toContain('Bloqueia o fechamento')
    expect(items[0]!.text()).toContain('300,00')
    expect(items[0]!.text()).not.toContain('R$')
    expect(items[1]!.text()).toContain('0 compras · Aberta')
    expect(items[1]!.text()).toContain('Fecha sozinha com valor zero')
    expect(items[2]!.text()).toContain('1 compra · Fechada')
    expect(items[2]!.text()).toContain('Pagamento de fatura nas pendências')
    expect(items[3]!.text()).toContain('1 compra · Paga')
    expect(items[3]!.text()).toContain('Paga')
    expect(
      wrapper.findAll('button').filter((button) => button.text() === 'Fechar fatura'),
    ).toHaveLength(1)
  })

  it('closes the blocking invoice from a dialog and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.close).mockResolvedValue({ id: 'i-1', status: 'CLOSED' } as never)

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await settle()
    expect(document.body.textContent).toContain('Fechar Outubro')
    expect(financialCardsApi.findById).toHaveBeenCalledWith('k-i-1')
    expect(document.body.textContent).toContain('Conta')
    dialogButton('Fechar fatura').click()
    await settle()

    expect(invoicesApi.close).toHaveBeenCalledWith('i-1')
    expect(toast.success).toHaveBeenCalledWith('Fatura fechada', expect.anything())
    expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(2)
  })

  it('keeps the invoice dialog open when the server refuses and closes it with Cancel', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.close).mockRejectedValue(problem(400, { error: 'invoice-not-open' }))
    vi.mocked(financialCardsApi.findById).mockResolvedValue({
      id: 'k-1',
      invoicePaymentDay: 10,
      wallet: null,
    } as never)

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await settle()
    dialogButton('Fechar fatura').click()
    await settle()
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(dialogError()).toContain('A fatura não está aberta')
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    dialogButton('Cancelar').click()
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('closes the dialogs with Escape', async () => {
    const { wrapper } = await render()
    const escape = () =>
      document
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    await rowOf(wrapper, 'Conta de luz')
      .findAll('button:not([role="checkbox"])')[1]!
      .trigger('click')
    await flushPromises()
    escape()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await buttonWithText(wrapper, 'Pagar').trigger('click')
    await flushPromises()
    wrapper.getComponent(PayMovementDialog).vm.$emit('close')
    await flushPromises()
    expect(wrapper.getComponent(PayMovementDialog).props('movement')).toBeNull()
  })

  it('closes the closing dialog with Escape', async () => {
    const { wrapper } = await render('/financial/closing', ready, { pendencies: [] })

    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    document
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('pays a pending item with the payment dialog and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)

    await buttonWithText(wrapper, 'Pagar').trigger('click')
    const dialog = wrapper.getComponent(PayMovementDialog)
    expect(dialog.props('movement')).toMatchObject({ id: 'm-1', invoicePayment: false })
    dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
    await settle()

    expect(movementsApi.pay).toHaveBeenCalledWith('m-1', { wallet: 'w-1', paidOn: '2026-11-21' })
    expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(2)
  })

  it('keeps the payment dialog open and shows what the server refuses inside it', async () => {
    const { wrapper } = await render()
    vi.mocked(movementsApi.pay).mockRejectedValue(problem(400, { error: 'invoice-not-open' }))

    await buttonWithText(wrapper, 'Pagar').trigger('click')
    const dialog = wrapper.getComponent(PayMovementDialog)
    dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
    await settle()

    expect(dialog.props('movement')).not.toBeNull()
    expect(dialog.props('messages')).toEqual([expect.stringContaining('A fatura não está aberta')])
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
  })

  it('badges an estimated pending item and hands it to the payment dialog', async () => {
    const { wrapper } = await render('/financial/closing', blocked, {
      pendencies: [{ ...movements[0]!, estimated: true }] as never,
    })

    expect(wrapper.find('[data-slot="pendencies"] [data-slot="estimated"]').text()).toBe('estimado')
    await buttonWithText(wrapper, 'Pagar').trigger('click')

    expect(wrapper.getComponent(PayMovementDialog).props('movement')).toMatchObject({
      estimated: true,
    })
  })

  it('flags the invoice payment when paying it', async () => {
    const { wrapper } = await render()

    await wrapper
      .findAll('[data-slot="pendencies"] tbody tr')[1]!
      .findAll('button:not([role="checkbox"])')[0]!
      .trigger('click')

    expect(wrapper.getComponent(PayMovementDialog).props('movement')).toMatchObject({
      id: 'm-2',
      invoicePayment: true,
    })
  })

  it('moves a pending item to the next open period and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(movementsApi.move).mockResolvedValue({} as never)

    await rowOf(wrapper, 'Conta de luz')
      .findAll('button:not([role="checkbox"])')[1]!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Mover “Conta de luz”')
    dialogButton('Mover').click()
    await settle()

    expect(movementsApi.move).toHaveBeenCalledWith('m-1', 'p-11')
    expect(toast.success).toHaveBeenCalledWith('Movimento movido', {
      description: '“Conta de luz” foi para Novembro.',
      duration: 4000,
    })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(2)
  })

  it('keeps the move dialog open and shows what the server refuses', async () => {
    const { wrapper } = await render()
    vi.mocked(movementsApi.move).mockRejectedValue(problem(400, { error: 'invoice-payment-moved' }))

    await rowOf(wrapper, 'Conta de luz')
      .findAll('button:not([role="checkbox"])')[1]!
      .trigger('click')
    await flushPromises()
    dialogButton('Mover').click()
    await settle()

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(dialogError()).toContain('Mova-o de volta')
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)

    dialogButton('Cancelar').click()
    await flushPromises()
    await rowOf(wrapper, 'Conta de luz')
      .findAll('button:not([role="checkbox"])')[1]!
      .trigger('click')
    await flushPromises()
    expect(dialogError()).toBe('')
  })

  it('cancels the move dialog and does not move without a chosen period', async () => {
    const { wrapper } = await render()

    await rowOf(wrapper, 'Conta de luz')
      .findAll('button:not([role="checkbox"])')[1]!
      .trigger('click')
    await flushPromises()
    dialogButton('Cancelar').click()
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(movementsApi.move).not.toHaveBeenCalled()
  })

  it('tells there is no open period after this one and disables moving', async () => {
    const { wrapper, router } = await render('/financial/closing', {
      ...blocked,
      nextOpenPeriod: null,
      targetPeriods: [],
    })

    expect(wrapper.find('[data-slot="no-next-period"]').text()).toContain(
      'Não há período aberto depois de Outubro',
    )
    expect(wrapper.find('[data-slot="no-next-period"]').text()).toContain(
      'Pague tudo ou crie um período para mover.',
    )
    expect(wrapper.find('[data-slot="checklist"]').text()).toContain(
      'Não há: pague tudo ou crie um',
    )
    expect(wrapper.find('[data-slot="checklist"]').text()).not.toContain(
      'Não é preciso: nada a mover',
    )
    expect(wrapper.find('[data-slot="checklist"]').findAll('li')[2]!.attributes('data-done')).toBe(
      'false',
    )
    expect(
      wrapper
        .find('[data-slot="pendencies"]')
        .findAll('button')
        .filter((button) => button.text() === 'Mover')
        .every((button) => button.attributes('disabled') !== undefined),
    ).toBe(true)

    await buttonWithText(wrapper, 'Criar período').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('financial-periods.create')
  })

  it('tells moving is not needed when there is no next period and nothing pending', async () => {
    const { wrapper } = await render(
      '/financial/closing',
      { ...ready, nextOpenPeriod: null, targetPeriods: [] },
      { pendencies: [] },
    )

    const nextPeriodItem = wrapper.find('[data-slot="checklist"]').findAll('li')[2]!
    expect(nextPeriodItem.attributes('data-done')).toBe('true')
    expect(nextPeriodItem.text()).toContain('Período seguinte aberto')
    expect(nextPeriodItem.text()).toContain('Não é preciso: nada a mover')
    expect(nextPeriodItem.text()).not.toContain('Não há: pague tudo ou crie um')
  })

  it('offers only creating a period in the alert, never paying everything', async () => {
    const { wrapper } = await render('/financial/closing', {
      ...blocked,
      nextOpenPeriod: null,
      targetPeriods: [],
    })

    const buttons = wrapper
      .find('[data-slot="no-next-period"]')
      .findAll('button')
      .map((button) => button.text())
    expect(buttons).toEqual(['Criar período'])
  })

  it('reads a missing next period the same as a null one', async () => {
    const withoutNext: Partial<ClosingSummaryView> = { ...blocked }
    delete withoutNext.nextOpenPeriod
    const { wrapper } = await render('/financial/closing', withoutNext as ClosingSummaryView)

    expect(wrapper.find('[data-slot="no-next-period"]').exists()).toBe(true)
  })

  it('says there is nothing pending and nothing in the invoices', async () => {
    const { wrapper } = await render('/financial/closing', ready, {
      pendencies: [],
    })

    expect(wrapper.find('[data-slot="pendencies"] [data-state="empty"]').text()).toContain(
      'Nenhuma pendência',
    )
    expect(wrapper.find('[data-slot="pendencies"] [data-state="empty"]').text()).not.toContain(
      'Tudo o que',
    )
    expect(wrapper.find('[data-slot="no-invoices"]').text()).toBe(
      'Nenhum cartão ativo neste período.',
    )
  })

  it('closes the period after confirming, tells the result and moves on to the oldest open one', async () => {
    const { wrapper, router } = await render('/financial/closing', ready, {
      pendencies: [],
    })
    vi.mocked(financialPeriodsApi.close).mockResolvedValue({
      revenues: 1000,
      expenses: 400,
      result: 600,
      recorded: true,
      toPay: 0,
      overdueExpenses: 0,
      paidOnCard: 0,
    })

    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Fechar Outubro?')
    expect(document.body.textContent).toContain('Grava o resultado e congela o período.')
    expect(document.body.querySelector('[data-slot="close-summary"]')!.textContent).toMatch(
      /Resultado.*600,00/,
    )
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(
      pageOf(
        periods.map((period) => (period.id === 'p-10' ? { ...period, status: 'CLOSED' } : period)),
      ),
    )
    dialogButton('Fechar período').click()
    await settle()

    expect(financialPeriodsApi.close).toHaveBeenCalledWith('p-10')
    expect(toast.success).toHaveBeenCalledWith(
      'Outubro encerrado',
      expect.objectContaining({
        description: expect.stringMatching(
          /^Resultado R\$\s600,00 gravado\. Faturas vazias fecharam com valor zero\.$/,
        ),
      }),
    )
    expect(router.currentRoute.value.name).toBe('closing')
    expect(router.currentRoute.value.query.period).toBe('p-11')
    expect(financialPeriodsApi.findClosing).toHaveBeenLastCalledWith('p-11')
    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')
    expect(wrapper.find('[data-slot="no-period"]').exists()).toBe(false)
  })

  it('shows the empty state when the last open period is closed', async () => {
    const { wrapper, router } = await render('/financial/closing?period=p-11', ready, {
      pendencies: [],
      list: [periods[0]!, periods[2]!],
    })
    vi.mocked(financialPeriodsApi.close).mockResolvedValue({
      revenues: 0,
      expenses: 0,
      result: 0,
      recorded: true,
      toPay: 0,
      overdueExpenses: 0,
      paidOnCard: 0,
    })
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(
      pageOf(periods.map((period) => ({ ...period, status: 'CLOSED' }))),
    )

    await buttonWithText(wrapper, 'Fechar Novembro').trigger('click')
    await flushPromises()
    dialogButton('Fechar período').click()
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento')
    expect(router.currentRoute.value.query.period).toBeUndefined()
    expect(wrapper.find('[data-slot="no-period"]').text()).toContain('Nenhum período para fechar')
    expect(wrapper.find('[data-slot="no-period"]').text()).not.toContain('Todos os períodos')
    expect(wrapper.find('[data-slot="no-period"]').findAll('p')).toHaveLength(1)
    expect(wrapper.find('[data-slot="no-period"] span svg').exists()).toBe(true)
    expect(wrapper.find('[data-slot="no-period"] button').text()).toBe('Criar período')
    expect(wrapper.find('[data-slot="checklist"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="pendencies"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="invoices"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'ContextSelect' }).exists()).toBe(true)
  })

  it('signs a negative result in the toast', async () => {
    const { wrapper } = await render('/financial/closing', ready, { pendencies: [] })
    vi.mocked(financialPeriodsApi.close).mockResolvedValue({
      revenues: 100,
      expenses: 400,
      result: -300,
      recorded: true,
      toPay: 0,
      overdueExpenses: 0,
      paidOnCard: 0,
    })

    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    dialogButton('Fechar período').click()
    await settle()

    expect(toast.success).toHaveBeenCalledWith(
      'Outubro encerrado',
      expect.objectContaining({ description: expect.stringMatching(/−R\$\s300,00/) }),
    )
  })

  it('keeps the dialog open when the server refuses to close and lets the user back out', async () => {
    const { wrapper } = await render('/financial/closing', ready, { pendencies: [] })
    vi.mocked(financialPeriodsApi.close).mockRejectedValue(
      problem(400, { error: 'financial-period-with-open-movements' }),
    )

    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    dialogButton('Fechar período').click()
    await settle()
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(dialogError()).toContain('O período ainda tem movimentos em aberto')
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    dialogButton('Cancelar').click()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await buttonWithText(wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    expect(dialogError()).toBe('')
  })

  it('follows the period of the URL when it changes from outside', async () => {
    const { wrapper, router } = await render()

    await router.push('/financial/closing?period=p-11')
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')
    expect(financialPeriodsApi.findClosing).toHaveBeenLastCalledWith('p-11')
  })

  it('goes to the oldest open period and fixes the address for one that is not open', async () => {
    const { wrapper, router } = await render('/financial/closing?period=p-11')

    await router.push('/financial/closing?period=p-09')
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
    expect(router.currentRoute.value.query).toEqual({ period: 'p-10' })
  })

  it('keeps the period of the URL when it changes while the periods are loading', async () => {
    const late = deferred<ReturnType<typeof pageOf<FinancialPeriodListView>>>()
    const { wrapper, router } = await render('/financial/closing', blocked, {
      periodsAnswer: late.promise,
    })

    await router.push('/financial/closing?period=p-11')
    await settle()
    expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
    late.resolve(pageOf(periods))
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')
  })

  it('puts the selector in the header context, with its label', async () => {
    const { wrapper } = await render()
    const select = wrapper.getComponent({ name: 'ContextSelect' })

    expect(select.props('label')).toBe('Período a fechar')
    expect(wrapper.get('[data-slot="page-context"]').element.contains(select.element)).toBe(true)
  })
  it('changes the period from the selector', async () => {
    const { wrapper, router } = await render()

    wrapper.findComponent({ name: 'ContextSelect' }).vm.$emit('update:modelValue', 'p-11')
    await settle()

    expect(router.currentRoute.value.query.period).toBe('p-11')
    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')

    wrapper.findComponent({ name: 'ContextSelect' }).vm.$emit('update:modelValue', '')
    await settle()
    expect(wrapper.find('h1').text()).toBe('Fechamento')
  })

  it('shows the empty state and loads nothing when no period is open', async () => {
    const { wrapper, router } = await render('/financial/closing', blocked, { list: [periods[2]!] })

    expect(wrapper.find('h1').text()).toBe('Fechamento')
    expect(financialPeriodsApi.findClosing).not.toHaveBeenCalled()
    expect(wrapper.find('[data-slot="no-period"]').text()).toContain('Nenhum período para fechar')
    expect(wrapper.find('[data-slot="checklist"]').exists()).toBe(false)

    await buttonWithText(wrapper, 'Criar período').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('financial-periods.create')
  })

  it('does not flash the empty state while the periods are loading or when they fail', async () => {
    serve()
    vi.mocked(financialPeriodsApi.findAll).mockRejectedValue(problem(500))
    const { router, plugins } = createTestPlugins({
      routes: [
        ...crudTestRoutes('financial-periods'),
        { path: '/financial/closing', name: 'closing', component: PeriodClosingView },
      ],
      stubActions: false,
      initialState: {},
    })
    await router.push('/financial/closing')
    const wrapper = mount(PeriodClosingView, { attachTo: document.body, global: { plugins } })
    await settle()

    expect(wrapper.find('[data-slot="no-period"]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
  })

  it('offers to read the periods again, once, in place of the content', async () => {
    const { wrapper, router } = await render('/financial/closing?period=p-11', blocked, {
      periodsAnswer: Promise.reject(problem(500)),
    })

    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(router.currentRoute.value.query.period).toBe('p-11')

    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(periods))
    await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
    await settle()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(financialPeriodsApi.findClosing).toHaveBeenLastCalledWith('p-11')
  })

  it('says once that nothing could be read and reads everything again', async () => {
    vi.mocked(walletBalancesApi.findAll).mockRejectedValueOnce(problem(500))
    const { wrapper } = await render('/financial/closing', blocked, {
      periodsAnswer: Promise.reject(problem(500)),
    })

    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)

    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(periods))
    const reads = vi.mocked(walletBalancesApi.findAll).mock.calls.length
    await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
    await settle()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(vi.mocked(walletBalancesApi.findAll).mock.calls.length).toBeGreaterThan(reads)
  })

  it('shows the error when the closing information cannot be loaded', async () => {
    serve()
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValue(problem(500))
    const { router, plugins } = createTestPlugins({
      routes: [
        ...crudTestRoutes('financial-periods'),
        { path: '/financial/closing', name: 'closing', component: PeriodClosingView },
      ],
      stubActions: false,
      initialState: {},
    })
    await router.push('/financial/closing')
    const wrapper = mount(PeriodClosingView, { attachTo: document.body, global: { plugins } })
    await settle()

    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
  })

  describe('selection and batch payment', () => {
    const water = { ...movements[0]!, id: 'm-4', name: 'Conta de água', value: 50 }
    const expenses = [movements[0]!, water]

    function boxes(wrapper: Wrapper) {
      return wrapper.findAll('[data-slot="pendencies"] tbody [data-slot="checkbox"]')
    }

    function bar(wrapper: Wrapper) {
      return wrapper.find('[data-slot="selection-bar"]')
    }

    function barButton(wrapper: Wrapper, text: string) {
      return bar(wrapper)
        .findAll('button')
        .find((button) => button.text() === text)!
    }

    async function openBatch(wrapper: Wrapper) {
      await barButton(wrapper, 'Pagar selecionados').trigger('click')
      await flushPromises()
      return wrapper.getComponent(BatchPaymentDialog)
    }

    it('pages the pending items and picks only the ones of the page shown', async () => {
      const many = Array.from({ length: 30 }, (_, index) => ({
        ...movements[0]!,
        id: `m-${100 + index}`,
        name: `Conta ${index}`,
      }))
      const { wrapper } = await render('/financial/closing', blocked, { pendencies: many })

      expect(wrapper.findAll('[data-slot="pendencies"] tbody tr')).toHaveLength(25)
      const footer = wrapper.getComponent(ItemsTableFooter)
      expect(footer.text()).toContain('1–25 de 30 pendências')

      await wrapper.get('[data-slot="pendencies"] thead [data-slot="checkbox"]').trigger('click')
      expect(bar(wrapper).text()).toContain('25 selecionados')

      footer.vm.$emit('pageChanged', { currentPage: 1, pageSize: 25 })
      await settle()
      expect(wrapper.findAll('[data-slot="pendencies"] tbody tr')).toHaveLength(5)
      expect(bar(wrapper).text()).toContain('25 selecionados')
    })

    it('has no bar until a pending item is picked', async () => {
      const { wrapper } = await render()

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('picks a row, tints it and keeps the detail from opening', async () => {
      const { wrapper, router } = await render()
      const path = router.currentRoute.value.fullPath

      await boxes(wrapper)[0]!.trigger('click')

      expect(bar(wrapper).text()).toContain('1 selecionado')
      expect(bar(wrapper).text()).toContain('100,00')
      const rows = wrapper.findAll('[data-slot="pendencies"] tbody tr')
      expect(rows[0]!.attributes('data-picked')).toBe('true')
      expect(rows[1]!.attributes('data-picked')).toBeUndefined()
      expect(rows[0]!.attributes('data-state')).toBe('selected')
      expect(router.currentRoute.value.fullPath).toBe(path)
    })

    it('does not let an invoice payment be picked and says why', async () => {
      const { wrapper } = await render()

      expect(boxes(wrapper)[1]!.attributes('disabled')).toBeDefined()
      expect(
        wrapper
          .findAll('[data-slot="pendencies"] tbody [data-slot="pick-box"]')
          .map((box) => box.attributes('title')),
      ).toEqual([undefined, 'Pagamento de fatura se paga pela fatura', undefined])
    })

    it('picks every eligible row from the header and clears them from it', async () => {
      const { wrapper } = await render()
      const header = wrapper.find('[data-slot="pendencies"] thead [data-slot="checkbox"]')

      await header.trigger('click')
      expect(bar(wrapper).text()).toContain('1 despesa · 1 receita')
      expect(
        bar(wrapper).find('[data-slot="pay-wrapper"] button').attributes('disabled'),
      ).toBeDefined()

      await header.trigger('click')
      expect(bar(wrapper).exists()).toBe(false)
    })

    it('disables the header when nothing can be picked', async () => {
      const { wrapper } = await render('/financial/closing', blocked, {
        pendencies: [movements[1]!],
      })

      expect(
        wrapper
          .find('[data-slot="pendencies"] thead [data-slot="checkbox"]')
          .attributes('disabled'),
      ).toBeDefined()
    })

    it('offers to receive when only incomes are picked', async () => {
      const { wrapper } = await render()

      await boxes(wrapper)[2]!.trigger('click')

      expect(bar(wrapper).text()).toContain('Receber')
    })

    it('picks from the cards on the phone, with a select-all row above them', async () => {
      useCompactViewport(true)
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="select-all"]').text()).toContain('Selecionar todas')
      await wrapper
        .findAll('[data-slot="pendencies"] [data-layout="compact"] > div.cursor-pointer')[0]!
        .find('[data-slot="checkbox"]')
        .trigger('click')

      expect(bar(wrapper).text()).toContain('1 selecionado')
      expect(
        wrapper
          .findAll('[data-slot="pendencies"] [data-layout="compact"] > div.cursor-pointer')[0]!
          .attributes('data-picked'),
      ).toBe('true')

      await wrapper.find('[data-slot="select-all"] [data-slot="checkbox"]').trigger('click')
      expect(bar(wrapper).text()).toContain('1 despesa · 1 receita')
    })

    it('clears the selection from the bar', async () => {
      const { wrapper } = await render()
      await boxes(wrapper)[0]!.trigger('click')
      expect(bar(wrapper).exists()).toBe(true)

      await barButton(wrapper, 'Limpar seleção').trigger('click')

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('clears the selection when another period is chosen', async () => {
      const { wrapper, router } = await render()
      await boxes(wrapper)[0]!.trigger('click')
      expect(bar(wrapper).exists()).toBe(true)

      await router.replace({ query: { period: 'p-11' } })
      await settle()

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('opens the batch dialog with the picked items and the active wallets and cards', async () => {
      const { wrapper } = await render('/financial/closing', blocked, { pendencies: expenses })
      await boxes(wrapper)[0]!.trigger('click')
      await boxes(wrapper)[1]!.trigger('click')

      const dialog = await openBatch(wrapper)

      expect(dialog.props('open')).toBe(true)
      expect(dialog.props('movements').map(({ id }) => id)).toEqual(['m-1', 'm-4'])
      expect(dialog.props('wallets')).toEqual([{ id: 'w-1', name: 'Conta' }])
    })

    it('pays the batch, clears the selection and reloads the closing', async () => {
      vi.mocked(movementsApi.payAll).mockResolvedValue([])
      const { wrapper } = await render('/financial/closing', blocked, { pendencies: expenses })
      await boxes(wrapper)[0]!.trigger('click')
      await boxes(wrapper)[1]!.trigger('click')
      const dialog = await openBatch(wrapper)
      const form = {
        wallet: 'w-1',
        paidOn: '2026-11-21',
        movements: [
          { id: 'm-1', discount: 0 },
          { id: 'm-4', discount: 0 },
        ],
      }

      dialog.vm.$emit('pay', form, { receiving: false, total: 150, walletName: 'Conta' })
      await settle()

      expect(movementsApi.payAll).toHaveBeenCalledWith(form)
      expect(toast.success).toHaveBeenCalledWith('2 pagamentos registrados', expect.anything())
      expect(dialog.props('open')).toBe(false)
      expect(bar(wrapper).exists()).toBe(false)
      expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(2)
    })

    it('keeps everything and marks the lines when the server refuses the batch', async () => {
      vi.mocked(movementsApi.payAll).mockRejectedValue(
        problem(422, {
          error: 'batch-payment-refused',
          parameters: { lines: [{ id: 'm-1', error: 'movement-already-paid' }] },
        }),
      )
      const { wrapper } = await render('/financial/closing', blocked, { pendencies: expenses })
      await boxes(wrapper)[0]!.trigger('click')
      await boxes(wrapper)[1]!.trigger('click')
      const dialog = await openBatch(wrapper)

      dialog.vm.$emit('pay', { wallet: 'w-1', movements: [] }, { receiving: false, total: 1 })
      await settle()

      expect(dialog.props('open')).toBe(true)
      expect(dialog.props('refusals')).toEqual({ 'm-1': 'movement-already-paid' })
      expect(bar(wrapper).exists()).toBe(true)
      expect(toast.success).not.toHaveBeenCalled()
    })

    it('takes a line out of the batch and closes the dialog without clearing the rest', async () => {
      const { wrapper } = await render('/financial/closing', blocked, { pendencies: expenses })
      await boxes(wrapper)[0]!.trigger('click')
      await boxes(wrapper)[1]!.trigger('click')
      const dialog = await openBatch(wrapper)

      dialog.vm.$emit('remove', 'm-1')
      await flushPromises()
      expect(bar(wrapper).text()).toContain('1 selecionado')

      dialog.vm.$emit('close')
      await flushPromises()
      expect(dialog.props('open')).toBe(false)
      expect(bar(wrapper).exists()).toBe(true)
    })
  })

  it('asks for the wallets and cards without waiting for the periods, its only option', async () => {
    vi.mocked(financialPeriodsApi.findAll).mockReturnValueOnce(new Promise(() => {}))

    await render()

    expect(walletBalancesApi.findAll).toHaveBeenCalledTimes(1)
    expect(financialCardsApi.findAll).toHaveBeenCalledTimes(1)
    expect(financialCostCentersApi.findAll).not.toHaveBeenCalled()
    expect(financialClassificationsApi.findAll).not.toHaveBeenCalled()
  })

  it('reads the wallets again after a payment, without waiting for the closing', async () => {
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    const { wrapper } = await render()
    vi.mocked(financialPeriodsApi.findClosing).mockReturnValue(new Promise(() => {}))

    wrapper
      .getComponent(PayMovementDialog)
      .vm.$emit(
        'pay',
        { id: 'm-1', name: 'Luz', type: 'EXPENSE' },
        { wallet: 'w-1', paidOn: '2026-11-21' },
      )
    await flushPromises()

    expect(walletBalancesApi.findAll).toHaveBeenCalledTimes(2)
  })

  it('leaves the failure to read the wallets again to the general notice', async () => {
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    const { wrapper } = await render()
    const refused = problem(500)
    vi.mocked(walletBalancesApi.findAll).mockRejectedValueOnce(refused)

    wrapper
      .getComponent(PayMovementDialog)
      .vm.$emit(
        'pay',
        { id: 'm-1', name: 'Luz', type: 'EXPENSE' },
        { wallet: 'w-1', paidOn: '2026-11-21' },
      )
    await flushPromises()

    expect(isHandled(refused)).toBe(false)
  })
})

describe('PeriodClosingView answers that arrive late', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const recorded = {
    revenues: 1000,
    expenses: 400,
    result: 600,
    recorded: true,
    toPay: 0,
    overdueExpenses: 0,
    paidOnCard: 0,
  }

  function withOctoberClosed(list = periods) {
    vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(
      pageOf(
        list.map((period) => (period.id === 'p-10' ? { ...period, status: 'CLOSED' } : period)),
      ),
    )
  }

  async function closingThenCancelled(
    options: Parameters<typeof serve>[1] = { pendencies: movements },
  ) {
    const rendered = await render('/financial/closing', ready, options)
    const late = deferred<typeof recorded>()
    vi.mocked(financialPeriodsApi.close).mockReturnValue(late.promise)
    await buttonWithText(rendered.wrapper, 'Fechar Outubro').trigger('click')
    await flushPromises()
    dialogButton('Fechar período').click()
    await flushPromises()
    dialogButton('Cancelar').click()
    await flushPromises()
    return { ...rendered, late }
  }

  it('does not move to another period when the cancelled closing succeeds', async () => {
    const { wrapper, router, late } = await closingThenCancelled()

    withOctoberClosed()
    late.resolve(recorded)
    await settle()

    expect(toast.success).toHaveBeenCalledWith('Outubro encerrado', expect.anything())
    expect(router.currentRoute.value.query.period).toBe('p-10')
    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Encerrado',
    )
    expect(buttonWithText(wrapper, 'Fechar Outubro').attributes('disabled')).toBeDefined()
  })

  it('keeps the closed period shown when it was the last open one', async () => {
    const { wrapper, late } = await closingThenCancelled({ list: [periods[1]!] })

    withOctoberClosed([periods[1]!])
    late.resolve(recorded)
    await settle()

    expect(wrapper.find('[data-slot="no-period"]').exists()).toBe(false)
    expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
  })

  it('shows no period when the menu link is clicked after the last open one was closed', async () => {
    const { wrapper, router, late } = await closingThenCancelled({ list: [periods[1]!] })
    withOctoberClosed([periods[1]!])
    late.resolve(recorded)
    await settle()

    await router.push('/financial/closing')
    await settle()

    expect(wrapper.find('[data-slot="no-period"]').exists()).toBe(true)
  })

  it('keeps the address and the screen together going back to a period closed meanwhile', async () => {
    const { wrapper, router, late } = await closingThenCancelled()
    withOctoberClosed()
    late.resolve(recorded)
    await settle()
    await router.push('/financial/closing')
    await settle()

    router.back()
    await settle()

    expect(wrapper.find('h1').text()).toBe('Fechamento de Novembro')
    expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
  })

  it('drops the period from the address going back with none open', async () => {
    const { wrapper, router, late } = await closingThenCancelled({ list: [periods[1]!] })
    withOctoberClosed([periods[1]!])
    late.resolve(recorded)
    await settle()
    await router.push('/financial/closing')
    await settle()

    router.back()
    await settle()

    expect(wrapper.find('[data-slot="no-period"]').exists()).toBe(true)
    expect(router.currentRoute.value.query).toEqual({})
  })

  const december = { ...periods[0]!, id: 'p-12', name: 'Dezembro', startingAt: '2026-12-01' }

  it.each(['Pagar', 'Mover'])(
    'stays on the period chosen with the %s dialog open',
    async (label) => {
      const list = [december, ...periods]
      const { wrapper, router, late } = await closingThenCancelled({ list })
      await router.push('/financial/closing?period=p-12')
      await settle()
      await rowOf(wrapper, 'Conta de luz')
        .findAll('button')
        .find((button) => button.text() === label)!
        .trigger('click')
      await flushPromises()

      withOctoberClosed(list)
      late.resolve(recorded)
      await settle()

      expect(router.currentRoute.value.query.period).toBe('p-12')
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    },
  )

  it('shows on the page the failure of a closing whose dialog was cancelled', async () => {
    const { wrapper, late } = await closingThenCancelled()

    late.reject(problem(400, { error: 'financial-period-with-open-movements' }))
    await settle()

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'Outubro: O período ainda tem movimentos em aberto',
    )
  })

  async function moveThenOpenAnother() {
    const late = deferred<never>()
    vi.mocked(movementsApi.move).mockReturnValue(late.promise)
    const rendered = await render()
    const dialog = () => rendered.wrapper.getComponent(MoveMovementDialog)
    const move = (name: string) =>
      rowOf(rendered.wrapper, name)
        .findAll('button')
        .find((button) => button.text() === 'Mover')!
        .trigger('click')
    await move('Conta de luz')
    dialog().vm.$emit('confirm', dialog().props('movement'), november)
    dialog().vm.$emit('close')
    await move('Freela')
    return { ...rendered, late, dialog }
  }

  it('keeps the move dialog of another movement open when the cancelled one succeeds', async () => {
    const { late, dialog } = await moveThenOpenAnother()

    late.resolve(undefined as never)
    await settle()

    expect(dialog().props('movement')?.id).toBe('m-3')
    expect(toast.success).toHaveBeenCalled()
  })

  it('names the movement on the page when the cancelled move fails', async () => {
    const { wrapper, late, dialog } = await moveThenOpenAnother()

    late.reject(problem(500))
    await settle()

    expect(dialog().props('messages')).toEqual([])
    expect(wrapper.find('[data-slot="server-error"]').text()).toContain('Conta de luz: ')
  })

  it.each([
    ['succeeds', (late: ReturnType<typeof deferred<never>>) => late.resolve(undefined as never)],
    ['fails', (late: ReturnType<typeof deferred<never>>) => late.reject(problem(500))],
  ])('leaves the screen already left alone when the move %s', async (_, answer) => {
    const { wrapper, late } = await moveThenOpenAnother()
    const readings = vi.mocked(financialPeriodsApi.findClosing).mock.calls.length

    wrapper.unmount()
    answer(late)
    await settle()

    expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(readings)
  })

  it('drops the late message of a move when moving again', async () => {
    const { wrapper, late, dialog } = await moveThenOpenAnother()
    late.reject(problem(500))
    await settle()

    dialog().vm.$emit('close')
    await rowOf(wrapper, 'Conta de luz')
      .findAll('button')
      .find((button) => button.text() === 'Mover')!
      .trigger('click')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
  })

  it.each(['the payment', 'the batch'])(
    'drops the late message of %s when another period is chosen',
    async (what) => {
      const late = deferred<never>()
      vi.mocked(movementsApi.pay).mockReturnValue(late.promise)
      vi.mocked(movementsApi.payAll).mockReturnValue(late.promise)
      const { wrapper, router } = await render()
      if (what === 'the batch') {
        await rowOf(wrapper, 'Conta de luz').get('[role="checkbox"]').trigger('click')
        wrapper.getComponent({ name: 'SelectionBar' }).vm.$emit('pay')
        await flushPromises()
        const batch = wrapper.getComponent(BatchPaymentDialog)
        batch.vm.$emit(
          'pay',
          { wallet: 'w-1', paidOn: '2026-11-21', movements: [{ id: 'm-1', discount: 0 }] },
          { receiving: false, total: 100 },
        )
        batch.vm.$emit('close')
      } else {
        await rowOf(wrapper, 'Conta de luz')
          .findAll('button')
          .find((button) => button.text() === 'Pagar')!
          .trigger('click')
        await flushPromises()
        const dialog = wrapper.getComponent(PayMovementDialog)
        dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
        dialog.vm.$emit('close')
      }
      late.reject(problem(500))
      await settle()
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)

      await router.push('/financial/closing?period=p-11')
      await settle()

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    },
  )

  it('keeps what was picked while a batch was being paid and names the failed one', async () => {
    const late = deferred<never[]>()
    vi.mocked(movementsApi.payAll).mockReturnValue(late.promise)
    const { wrapper } = await render()
    const pick = (name: string) => rowOf(wrapper, name).get('[role="checkbox"]').trigger('click')
    await pick('Conta de luz')
    wrapper.getComponent({ name: 'SelectionBar' }).vm.$emit('pay')
    await flushPromises()
    const batch = wrapper.getComponent(BatchPaymentDialog)
    batch.vm.$emit(
      'pay',
      { wallet: 'w-1', paidOn: '2026-11-21', movements: [{ id: 'm-1', discount: 0 }] },
      { receiving: false, total: 100 },
    )
    batch.vm.$emit('close')
    await pick('Freela')

    late.resolve([])
    await settle()

    expect(batch.props('movements').map((movement: { id: string }) => movement.id)).toEqual(['m-3'])
  })

  it('does not touch the address after the screen was left', async () => {
    const { wrapper, router, late } = await closingThenCancelled()
    const replace = vi.spyOn(router, 'replace')

    wrapper.unmount()
    late.resolve(recorded)
    await settle()

    expect(replace).not.toHaveBeenCalled()
    expect(financialPeriodsApi.findAll).toHaveBeenCalledTimes(1)
  })

  async function openOn(wrapper: Wrapper, what: string) {
    if (what === 'closing an invoice') {
      await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    } else if (what === 'the batch') {
      await rowOf(wrapper, 'Conta de luz').find('[role="checkbox"]').trigger('click')
      await buttonWithText(wrapper, 'Pagar selecionados').trigger('click')
    } else {
      await rowOf(wrapper, 'Conta de luz')
        .findAll('button')
        .find((button) => button.text() === what)!
        .trigger('click')
    }
    await flushPromises()
  }

  it.each(['Pagar', 'Mover', 'the batch', 'closing an invoice'])(
    'closes the dialog of %s when another period is chosen',
    async (what) => {
      const { wrapper, router } = await render()
      await openOn(wrapper, what)
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()

      await router.push('/financial/closing?period=p-11')
      await settle()

      expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    },
  )

  it('does not open the invoice dialog of the period left behind', async () => {
    const { wrapper, router } = await render()
    const late = deferred<never>()
    vi.mocked(financialCardsApi.findById).mockReturnValue(late.promise)
    await openOn(wrapper, 'closing an invoice')

    await router.push('/financial/closing?period=p-11')
    await settle()
    late.resolve({ id: 'k-1', invoicePaymentDay: 10 } as never)
    await settle()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })
})

describe('PeriodClosingView reached again through its menu link', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(['/financial/closing', '/financial/closing?period=p-11'])(
    'goes back to the default period coming from %s',
    async (location) => {
      const { wrapper, router } = await render(location)
      vi.mocked(financialPeriodsApi.findClosing).mockClear()

      await router.push('/financial/closing')
      await settle()

      expect(wrapper.find('h1').text()).toBe('Fechamento de Outubro')
      expect(router.currentRoute.value.query).toEqual({ period: 'p-10' })
      expect(financialPeriodsApi.findClosing).toHaveBeenCalledTimes(1)
      expect(financialPeriodsApi.findClosing).toHaveBeenCalledWith('p-10')
    },
  )

  it('leaves the address of another screen alone when the person leaves', async () => {
    const { router } = await render('/financial/closing?period=p-11')
    vi.mocked(financialPeriodsApi.findClosing).mockClear()

    await router.push('/financial-periods')
    await settle()

    expect(router.currentRoute.value.fullPath).toBe('/financial-periods')
    expect(financialPeriodsApi.findClosing).not.toHaveBeenCalled()
  })
})

describe('PeriodClosingView when the period cannot be read', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the failure once, in place of the content, and reads the period again', async () => {
    const { wrapper, router } = await render('/financial/closing', ready)
    vi.mocked(financialPeriodsApi.findClosing).mockRejectedValueOnce(problem(500))

    await router.push('/financial/closing?period=p-11')
    await settle()

    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    for (const slot of ['summary', 'pendencies', 'invoices', 'checklist']) {
      expect(wrapper.find(`[data-slot="${slot}"]`).exists()).toBe(false)
    }

    await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
    await settle()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="checklist"]').findAll('li')).toHaveLength(3)
    expect(financialPeriodsApi.findClosing).toHaveBeenLastCalledWith('p-11')
  })
})

describe('PeriodClosingView with refunds', () => {
  it('writes a negative invoice total with a minus sign', async () => {
    document.body.replaceChildren()
    const negative = invoiceOf('i-1', 'Visa', 'OPEN', -40, 1)
    const { wrapper } = await render('/financial/closing', {
      ...blocked,
      invoices: [negative],
      openInvoices: [negative],
      emptyInvoices: [],
    })

    expect(wrapper.find('[data-slot="invoices"] li').text()).toContain('− 40,00')
  })
})
