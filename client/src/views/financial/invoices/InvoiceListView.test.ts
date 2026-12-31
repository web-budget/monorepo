import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import {
  buttonWithText,
  chooseBarOption,
  chooseRowAction,
  mountView,
  namedTestRoutes,
  pageOf,
  problem,
  settle,
} from '@/test/crud'
import type {
  CardListView,
  CardView,
  FinancialPeriodListView,
  FinancialPeriodView,
  InvoiceQuery,
  InvoiceView,
} from '@/types'
import InvoiceListView from '@/views/financial/invoices/InvoiceListView.vue'

vi.mock('@/api/invoices')
vi.mock('@/api/financialLookups')
vi.mock('@/api/financialPeriods')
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
  },
  { id: 'p-10', name: 'Outubro', startingAt: '2026-10-01', endingAt: '2026-10-31', status: 'OPEN' },
] as FinancialPeriodListView[]

const visa = { id: 'c-1', name: 'Visa Platinum', lastFourDigits: '4821' }
const master = { id: 'c-2', name: 'Master', lastFourDigits: '1177' }

const invoices: InvoiceView[] = [
  {
    id: 'i-1',
    status: 'OPEN',
    value: 500,
    purchaseCount: 4,
    card: visa,
    financialPeriod: { id: 'p-11', name: 'Novembro', status: 'OPEN', expired: false },
  },
  {
    id: 'i-2',
    status: 'CLOSED',
    value: 80.5,
    purchaseCount: 2,
    dueDate: '2026-12-10',
    card: master,
    financialPeriod: { id: 'p-11', name: 'Novembro', status: 'OPEN', expired: false },
    payment: { id: 'm-1', name: 'Pagamento de fatura, Master', value: 80.5 },
  },
  {
    id: 'i-3',
    status: 'PAID',
    value: 0,
    purchaseCount: 0,
    card: visa,
    financialPeriod: { id: 'p-10', name: 'Outubro', status: 'OPEN', expired: false },
  },
]

function serve(content = invoices, total = content.length, periodList = periods) {
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(periodList))
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(
    pageOf([{ id: 'c-1', name: 'Visa Platinum' }] as CardListView[]),
  )
  vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf(content, total))
  vi.mocked(invoicesApi.counts).mockResolvedValue({ open: 2, closed: 1, paid: 4, total: 7 })
}

function listCalls() {
  return vi.mocked(invoicesApi.findAll).mock.calls
}

function sameCounts(total: number) {
  return { open: total, closed: total, paid: total, total }
}

function serveCounts() {
  vi.mocked(invoicesApi.counts).mockImplementation((query) =>
    Promise.resolve(sameCounts(query.card ? 1 : query.financialPeriod ? 2 : 16)),
  )
}

function tabCounts(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  return wrapper.findAll('[data-slot="status-count"]').map((count) => count.text())
}

function lastQuery(): InvoiceQuery {
  return listCalls().slice(-1)[0]![0]
}

async function render(location?: string, content = invoices, total = content.length) {
  serve(content, total)
  return mountView(
    InvoiceListView,
    'invoices',
    {},
    {},
    location,
    namedTestRoutes('purchases.create', 'imports.create', 'financial-periods.create'),
  )
}

describe('InvoiceListView', () => {
  it('asks for the periods from the newest to the oldest', async () => {
    await render()

    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'startingAt,desc' }),
    )
  })

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens on the period that contains today, by the name of the card, with the counts', async () => {
    const { wrapper, router } = await render()

    expect(wrapper.find('h1').text()).toBe('Fatura do cartão')
    expect(lastQuery()).toEqual({
      card: undefined,
      financialPeriod: 'p-11',
      statuses: undefined,
      page: 0,
      size: 25,
      sort: 'name,asc',
    })
    expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
    expect(wrapper.findAll('[data-slot="status-count"]').map((count) => count.text())).toEqual([
      '2',
      '1',
      '4',
      '7',
    ])
    expect(invoicesApi.counts).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ financialPeriod: 'p-11', statuses: undefined }),
    )
  })

  it('shows the card with its last digits, the period, the purchases, the due date, the total and the status', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Cartão',
      'Período',
      'Compras',
      'Vencimento',
      'Total (R$)',
      'Situação',
      'Ações',
    ])
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.findAll('td').map((cell) => cell.text())).toEqual([
      'Visa Platinum ••4821',
      'Novembro',
      '4',
      'após fechar',
      '500,00',
      'Aberta',
      '',
    ])
    expect(rows[1]!.findAll('td').map((cell) => cell.text())).toEqual([
      'Master ••1177',
      'Novembro',
      '2',
      '10/12/2026',
      '80,50',
      'Fechada',
      '',
    ])
    expect(rows[1]!.attributes('data-state')).toBe('selected')
    expect(rows[2]!.find('td:nth-child(4)').text()).toBe('após fechar')
    expect(rows[2]!.text()).toContain('Paga')
    expect(wrapper.text()).toContain('1–3 de 3 faturas')
  })

  it('offers the import and the new purchase in the header', async () => {
    const { wrapper } = await render()

    expect(
      wrapper
        .find('[data-slot="page-actions"]')
        .findAll('button')
        .map((button) => button.text()),
    ).toEqual(['Importar fatura', 'Nova compra'])
  })

  it('opens with the state of the URL, which stays there', async () => {
    const location = '/invoices?period=p-10&card=c-1&status=OPEN&sort=value,asc'

    const { router } = await render(location)

    expect(lastQuery()).toEqual({
      card: 'c-1',
      financialPeriod: 'p-10',
      statuses: ['OPEN'],
      page: 0,
      size: 25,
      sort: 'value,asc',
    })
    expect(router.currentRoute.value.fullPath).toBe(location)
  })

  it('has no default period when there is none', async () => {
    serve(invoices, 3, [])
    await mountView(InvoiceListView, 'invoices')

    expect(lastQuery().financialPeriod).toBeUndefined()
  })

  it('shows the standard bar: the tabs ending in Todas, the filters with the label inside and Limpar', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('[data-slot="filter-card"]').exists()).toBe(true)
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    expect(
      wrapper.findAll('[role="group"] button').map((tab) => tab.text().replace(/\s*\d+$/, '')),
    ).toEqual(['Abertas', 'Fechadas', 'Pagas', 'Todas'])
    expect(
      wrapper.findAll('button[data-slot="bar-filter"]').map((button) => button.text()),
    ).toEqual(['PeríodoNovembro', 'CartãoTodas'])
  })

  it('reloads with each filter and with the tabs', async () => {
    const { wrapper } = await render()

    await chooseBarOption(wrapper, 'Período', 'Outubro')
    expect(lastQuery().financialPeriod).toBe('p-10')

    await chooseBarOption(wrapper, 'Período', 'Todos')
    expect(lastQuery().financialPeriod).toBeUndefined()

    await chooseBarOption(wrapper, 'Cartão', 'Visa Platinum')
    expect(lastQuery().card).toBe('c-1')

    await buttonWithText(wrapper, 'Fechadas').trigger('click')
    await flushPromises()
    expect(lastQuery().statuses).toEqual(['CLOSED'])
    expect(listCalls()).toHaveLength(5)
  })

  it('recounts the tabs when the period or the card change, and on Limpar', async () => {
    const { wrapper } = await render()
    serveCounts()

    await chooseBarOption(wrapper, 'Período', 'Outubro')
    expect(tabCounts(wrapper)).toEqual(['2', '2', '2', '2'])

    await chooseBarOption(wrapper, 'Cartão', 'Visa Platinum')
    expect(tabCounts(wrapper)).toEqual(['1', '1', '1', '1'])

    await buttonWithText(wrapper, 'Limpar').trigger('click')
    await flushPromises()
    expect(tabCounts(wrapper)).toEqual(['16', '16', '16', '16'])
  })

  it('recounts the tabs when the browser goes back and forward', async () => {
    const { wrapper, router } = await render('/invoices?period=all')
    serveCounts()

    await router.push('/invoices?period=p-10')
    await flushPromises()
    expect(tabCounts(wrapper)).toEqual(['2', '2', '2', '2'])

    router.back()
    await flushPromises()
    expect(tabCounts(wrapper)).toEqual(['16', '16', '16', '16'])

    router.forward()
    await flushPromises()
    expect(tabCounts(wrapper)).toEqual(['2', '2', '2', '2'])
  })

  it('keeps the counts of the latest filter when an older answer arrives late', async () => {
    const { wrapper } = await render()
    const late: (() => void)[] = []
    vi.mocked(invoicesApi.counts).mockImplementation((query) =>
      query.financialPeriod === 'p-10'
        ? new Promise((resolve) => late.push(() => resolve(sameCounts(2))))
        : Promise.resolve(sameCounts(16)),
    )

    await chooseBarOption(wrapper, 'Período', 'Outubro')
    await chooseBarOption(wrapper, 'Período', 'Todos')
    late.forEach((answer) => answer())
    await flushPromises()

    expect(tabCounts(wrapper)).toEqual(['16', '16', '16', '16'])
  })

  it('turns Limpar on with a period, a card or a tab other than Todas, and clears them all', async () => {
    const { wrapper, router } = await render('/invoices?period=p-10&card=c-1&status=PAID')
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

    const callsBefore = listCalls().length
    await buttonWithText(wrapper, 'Limpar').trigger('click')
    await flushPromises()

    expect(listCalls()).toHaveLength(callsBefore + 1)
    expect(lastQuery()).toMatchObject({
      card: undefined,
      financialPeriod: undefined,
      statuses: undefined,
    })
    expect(router.currentRoute.value.query).toEqual({ period: 'all' })
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('turns Limpar on with each filter alone', async () => {
    const onlyPeriod = await render('/invoices?period=p-10')
    expect(buttonWithText(onlyPeriod.wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

    const onlyCard = await render('/invoices?period=all&card=c-1')
    expect(buttonWithText(onlyCard.wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

    const onlyTab = await render('/invoices?period=all&status=OPEN')
    expect(buttonWithText(onlyTab.wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

    const none = await render('/invoices?period=all')
    expect(buttonWithText(none.wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('sorts and goes to the next page', async () => {
    const { wrapper } = await render(undefined, invoices, 40)

    await buttonWithText(wrapper, 'Total (R$)').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('value,asc')

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
    await flushPromises()
    expect(lastQuery()).toMatchObject({ page: 1, size: 25 })
  })

  it('sorts by the period and keeps the order in the url', async () => {
    const { wrapper, router } = await render(undefined, invoices)

    await buttonWithText(wrapper, 'Período').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('period,asc')
    expect(router.currentRoute.value.query.sort).toBe('period,asc')

    await buttonWithText(wrapper, 'Período').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('period,desc')
    expect(router.currentRoute.value.query.sort).toBe('period,desc')
  })

  it('shows the empty state with a way to create a period and clears the filters from no-result', async () => {
    const { wrapper, router } = await render(undefined, [])
    const empty = wrapper.find('[data-state="empty"]')
    expect(empty.text()).toContain('Nenhuma fatura neste período')
    expect(empty.text()).toContain('Crie um período para gerar as faturas.')
    expect(empty.find('button').text()).toBe('Criar')

    await empty.find('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('financial-periods.create')

    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))
    await buttonWithText(wrapper, 'Pagas').trigger('click')
    await flushPromises()
    const noResult = wrapper.find('[data-state="no-result"]')
    expect(noResult.text()).toContain('Nenhuma fatura com esses filtros')
    expect(noResult.text()).toContain('Mude os filtros ou limpe a busca.')

    await noResult.find('button').trigger('click')
    await flushPromises()
    expect(lastQuery()).toMatchObject({ statuses: undefined, financialPeriod: undefined })
  })

  it('shows the error state and retries', async () => {
    serve()
    vi.mocked(invoicesApi.findAll).mockRejectedValue(problem(500))
    const { wrapper } = await mountView(InvoiceListView, 'invoices')
    const error = wrapper.find('[data-state="error"]')
    expect(error.text()).toContain('Não foi possível carregar as faturas')
    expect(error.text()).toContain('O servidor não respondeu. Seus filtros continuam na URL.')

    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf(invoices))
    await error.find('button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
  })

  it('shows the server error when the options cannot be loaded', async () => {
    serve()
    vi.mocked(financialCardsApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(InvoiceListView, 'invoices')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
  })

  it('goes to the purchase form and to the import from the header buttons', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Nova compra').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('purchases.create')
    expect(router.currentRoute.value.query).toEqual({})

    await buttonWithText(wrapper, 'Importar fatura').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('imports.create')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('leaves the count out when it cannot be read and opens the detail from the row', async () => {
    serve()
    vi.mocked(invoicesApi.counts).mockRejectedValue(problem(500))
    const { wrapper, router } = await mountView(InvoiceListView, 'invoices')
    await flushPromises()

    expect(wrapper.find('[data-slot="status-count"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    expect(toast.error).not.toHaveBeenCalled()
    await wrapper.find('tbody tr').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('invoices.detail')
    expect(router.currentRoute.value.params.id).toBe('i-1')
  })

  it('offers the row menu: open, and on an open invoice a purchase, the import and the close', async () => {
    const { wrapper, router } = await render()

    await wrapper.findAll('button[aria-label="Mais ações"]')[0]!.trigger('keydown', {
      key: 'Enter',
    })
    await flushPromises()
    expect(
      [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(['Abrir fatura', 'Nova compra', 'Importar fatura', 'Fechar fatura'])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    await chooseRowAction(wrapper, 0, 'Nova compra')
    expect(router.currentRoute.value.name).toBe('purchases.create')
    expect(router.currentRoute.value.query).toEqual({ card: 'c-1', period: 'p-11' })

    await chooseRowAction(wrapper, 0, 'Importar fatura')
    expect(router.currentRoute.value.name).toBe('imports.create')
    expect(router.currentRoute.value.query).toEqual({ card: 'c-1', period: 'p-11' })

    await chooseRowAction(wrapper, 1, 'Abrir fatura')
    expect(router.currentRoute.value.name).toBe('invoices.detail')
    expect(router.currentRoute.value.params.id).toBe('i-2')
  })

  it('offers only to open an invoice that is no longer open', async () => {
    const { wrapper } = await render()

    await wrapper.findAll('button[aria-label="Mais ações"]')[1]!.trigger('keydown', {
      key: 'Enter',
    })
    await flushPromises()

    expect(
      [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(['Abrir fatura'])
  })

  it('offers no close on an open invoice without purchases', async () => {
    const { wrapper } = await render(undefined, [{ ...invoices[0]!, purchaseCount: 0 }])

    await wrapper.find('button[aria-label="Mais ações"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(
      [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(['Abrir fatura', 'Nova compra', 'Importar fatura'])
  })

  it('previews the close from the row menu, then closes and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(financialCardsApi.findById).mockResolvedValue({
      id: 'c-1',
      invoicePaymentDay: 10,
      wallet: { name: 'Conta corrente' },
    } as CardView)
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue({
      id: 'p-11',
      name: '11/2026',
      endingAt: '2026-11-30',
    } as FinancialPeriodView)
    vi.mocked(invoicesApi.close).mockResolvedValue({ ...invoices[0]!, status: 'CLOSED' })

    await chooseRowAction(wrapper, 0, 'Fechar fatura')
    await flushPromises()

    const dialog = document.body.textContent!
    expect(dialog).toContain('Fechar a fatura de Novembro, Visa Platinum?')
    expect(dialog).toContain('10/12/2026')
    expect(dialog).toContain('Conta corrente')
    const reloads = listCalls().length
    vi.mocked(invoicesApi.counts).mockClear()

    ;[...document.body.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Fechar fatura')!
      .click()
    await flushPromises()

    expect(invoicesApi.close).toHaveBeenCalledWith('i-1')
    expect(toast.success).toHaveBeenCalledWith('Fatura fechada', {
      description: 'Pagamento de fatura de R$\u00a0500,00 gerado, em aberto.',
      duration: 4000,
    })
    expect(listCalls()).toHaveLength(reloads + 1)
    expect(invoicesApi.counts).toHaveBeenCalledTimes(1)
  })

  describe('the counts of the tabs', () => {
    async function opened(location?: string) {
      const rendered = await render(location, invoices, 40)
      await settle()
      vi.mocked(invoicesApi.findAll).mockClear()
      vi.mocked(invoicesApi.counts).mockClear()
      return rendered
    }

    it.each([
      ['switching tabs', 'Pagas', { statuses: ['PAID'] }],
      ['sorting', 'Total (R$)', { sort: 'value,asc' }],
    ])('does not ask for them again when %s', async (_, button, query) => {
      const { wrapper } = await opened()

      await buttonWithText(wrapper, button).trigger('click')
      await settle()

      expect(invoicesApi.findAll).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(query))
      expect(invoicesApi.counts).not.toHaveBeenCalled()
    })

    it('does not ask for them again when turning the page', async () => {
      const { wrapper } = await opened()

      await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
      await settle()

      expect(invoicesApi.findAll).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ page: 1 }),
      )
      expect(invoicesApi.counts).not.toHaveBeenCalled()
    })

    it('asks for them once when a filter changes', async () => {
      const { wrapper } = await opened()

      await chooseBarOption(wrapper, 'Cartão', 'Visa Platinum')
      await settle()

      expect(invoicesApi.findAll).toHaveBeenCalledTimes(1)
      expect(invoicesApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ card: 'c-1' }),
      )
    })

    it('asks for them once when the URL changes from outside', async () => {
      const { router } = await opened('/invoices?period=p-11')

      await router.push('/invoices?period=p-10')
      await settle()

      expect(invoicesApi.findAll).toHaveBeenCalledTimes(1)
      expect(invoicesApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ financialPeriod: 'p-10' }),
      )
    })

    it('keeps them on the filter when the table is sorted before its listing arrives', async () => {
      const { wrapper } = await opened()
      vi.mocked(invoicesApi.findAll).mockReturnValueOnce(new Promise(() => undefined))

      await chooseBarOption(wrapper, 'Cartão', 'Visa Platinum')
      await settle()
      await buttonWithText(wrapper, 'Total (R$)').trigger('click')
      await settle()

      expect(invoicesApi.counts).toHaveBeenLastCalledWith(expect.objectContaining({ card: 'c-1' }))
    })
  })

  it('does not give the name an unconditional minimum width of its own', async () => {
    const { wrapper } = await render()

    const name = wrapper.get('tbody [data-slot="truncated-text"]')
    expect(name.classes()).toContain('md:min-w-0')
    expect(name.classes()).not.toContain('md:min-w-36')
  })
})

describe('InvoiceListView reached again through its menu link', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it.each([undefined, '/invoices?period=all&status=OPEN'])(
    'reapplies the default period and lists it once coming from %s',
    async (location) => {
      const { router } = await render(location ?? '/invoices')
      await settle()
      vi.mocked(invoicesApi.findAll).mockClear()
      vi.mocked(invoicesApi.counts).mockClear()

      await router.push('/invoices')
      await settle()

      expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
      expect(listCalls()).toHaveLength(1)
      expect(lastQuery().financialPeriod).toBe('p-11')
      expect(lastQuery().statuses).toBeUndefined()
      expect(invoicesApi.counts).toHaveBeenCalledTimes(1)
    },
  )
})

describe('InvoiceListView with refunds', () => {
  it('writes a negative invoice total with a minus sign', async () => {
    const { wrapper } = await render(undefined, [{ ...invoices[0]!, value: -40 }])

    expect(wrapper.find('tbody tr').text()).toContain('− 40,00')
  })
})
