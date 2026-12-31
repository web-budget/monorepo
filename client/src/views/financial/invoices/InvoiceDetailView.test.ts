import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { cardPurchasesApi } from '@/api/cardPurchases'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import { movementsApi } from '@/api/movements'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import CloseInvoiceDialog from '@/components/invoices/CloseInvoiceDialog.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import i18n from '@/locales'
import {
  buttonWithText,
  chooseRowAction,
  mountView,
  namedTestRoutes,
  pageOf,
  problem,
  useCompactViewport,
} from '@/test/crud'
import { deferred } from '@/test/deferred'
import type {
  CardPurchaseListView,
  CardView,
  FinancialPeriodView,
  InvoiceView,
  PagedResponse,
} from '@/types'
import { isHandled } from '@/utils/handledErrors'
import InvoiceDetailView from '@/views/financial/invoices/InvoiceDetailView.vue'

vi.mock('@/api/invoices')
vi.mock('@/api/cardPurchases')
vi.mock('@/api/financialLookups')
vi.mock('@/api/financialPeriods')
vi.mock('@/api/movements')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const invoice: InvoiceView = {
  id: 'i-1',
  status: 'OPEN',
  value: 700.5,
  purchaseCount: 5,
  card: { id: 'c-1', name: 'Visa Platinum', lastFourDigits: '1234' },
  financialPeriod: { id: 'p-11', name: 'Novembro de 2026', status: 'OPEN', expired: false },
}

const payment = { id: 'm-1', name: 'Pagamento de fatura, Visa Platinum', value: 700.5 }

function purchase(
  id: string,
  name: string,
  value: number,
  purchasedOn: string,
  costCenter: [string, string],
  classification: [string, string],
): CardPurchaseListView {
  return {
    id,
    name,
    value,
    purchasedOn,
    costCenter: { id: costCenter[0], name: costCenter[1], fullName: costCenter[1] },
    classification: { id: classification[0], name: classification[1], type: 'EXPENSE' },
  } as CardPurchaseListView
}

const purchases = [
  purchase('cp-1', 'Mercado', 300, '2026-11-02', ['cc-1', 'Casa'], ['cl-1', 'Mercado']),
  purchase('cp-2', 'Posto', 200, '2026-11-04', ['cc-2', 'Carro'], ['cl-2', 'Transporte']),
  purchase('cp-3', 'Pósto Ipê', 100.5, '2026-11-06', ['cc-2', 'Carro'], ['cl-2', 'Transporte']),
  purchase('cp-4', 'Padaria', 40, '2026-11-07', ['cc-1', 'Casa'], ['cl-1', 'Mercado']),
  purchase('cp-5', 'Cinema', 60, '2026-11-08', ['cc-3', 'Lazer'], ['cl-3', 'Cultura']),
]

const manyPurchases = Array.from({ length: 7 }, (_, index) =>
  purchase(
    `many-${index}`,
    `Compra ${index}`,
    100 - index,
    '2026-11-01',
    [`cc-${index}`, `Centro ${index}`],
    ['cl-1', 'Mercado'],
  ),
)

function serve(content: Partial<InvoiceView> = {}, purchaseList = purchases) {
  vi.mocked(invoicesApi.findById).mockImplementation((id) =>
    Promise.resolve({ ...invoice, id, ...content }),
  )
  vi.mocked(cardPurchasesApi.findAll).mockResolvedValue(pageOf(purchaseList))
  vi.mocked(financialCardsApi.findById).mockResolvedValue({
    id: 'c-1',
    lastFourDigits: '1234',
    invoicePaymentDay: 10,
    wallet: { id: 'w-1', name: 'Conta corrente' },
  } as CardView)
  vi.mocked(financialPeriodsApi.findById).mockResolvedValue({
    id: 'p-11',
    name: '11/2026',
    endingAt: '2026-11-30',
  } as FinancialPeriodView)
}

function mountInvoice(id: string, location?: string) {
  return mountView(
    InvoiceDetailView,
    'invoices',
    { id },
    {},
    location,
    namedTestRoutes('purchases.create', 'purchases.detail', 'imports.create', 'movements.detail'),
  )
}

async function render(
  content: Partial<InvoiceView> = {},
  purchaseList = purchases,
  location?: string,
) {
  serve(content, purchaseList)
  return mountInvoice('i-1', location)
}

type Rendered = Awaited<ReturnType<typeof render>>['wrapper']

function words(element: { element: Element }) {
  const parts: string[] = []
  const walker = document.createTreeWalker(element.element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (text) {
      parts.push(text)
    }
  }
  return parts.join(' ')
}

function headerActions(wrapper: Rendered) {
  return wrapper
    .find('[data-slot="page-actions"]')
    .findAll('a, button')
    .map((action) => action.text() || action.attributes('aria-label'))
}

function groupRows(wrapper: Rendered) {
  return wrapper.findAll('[data-slot="purchase-group"]')
}

function purchaseRows(wrapper: Rendered) {
  return wrapper.findAll('[data-slot="purchase"]')
}

function subtotalRows(wrapper: Rendered) {
  return wrapper.findAll('[data-slot="subtotal"]')
}

function subtotalTexts(wrapper: Rendered) {
  return subtotalRows(wrapper).map((row) => words(row))
}

function footer(wrapper: Rendered) {
  return words(wrapper.find('[data-slot="purchases-footer"]'))
}

async function search(wrapper: Rendered, text: string) {
  await wrapper.find('input[type="search"]').setValue(text)
  await wrapper.find('form[role="search"]').trigger('submit')
  await flushPromises()
}

async function choose(wrapper: Rendered, index: number, value: string) {
  wrapper.findAllComponents(FilterSelect)[index]!.vm.$emit('update:modelValue', value)
  await flushPromises()
}

describe('InvoiceDetailView', () => {
  it.each([
    ['a wide screen', false],
    ['a phone', true],
  ])('opens a purchase by the button on its name, on %s', async (_, phone) => {
    useCompactViewport(phone)
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Expandir').trigger('click')
    const push = vi.spyOn(router, 'push')
    const name = wrapper.find('[data-slot="purchase"] button')
    await name.trigger('click')
    await flushPromises()

    expect(push).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('purchases.detail')
    useCompactViewport(false)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    useCompactViewport(false)
  })

  afterEach(() => {
    useCompactViewport(false)
  })

  it('keeps the purchases of the invoice on screen when the previous one answers late', async () => {
    serve()
    const late = deferred<InvoiceView>()
    const latePurchases = deferred<PagedResponse<CardPurchaseListView>>()
    vi.mocked(invoicesApi.findById).mockImplementation((id) =>
      id === 'i-1' ? late.promise : Promise.resolve({ ...invoice, id }),
    )
    vi.mocked(cardPurchasesApi.findAll).mockImplementation((query) =>
      query.invoice === 'i-1' ? latePurchases.promise : Promise.resolve(pageOf([purchases[1]!])),
    )
    const { wrapper } = await mountInvoice('i-1')

    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()
    late.resolve(invoice)
    await flushPromises()
    latePurchases.resolve(pageOf([purchases[0]!]))
    await flushPromises()

    expect(wrapper.text()).toContain('Carro')
    expect(wrapper.text()).not.toContain('Casa')
  })

  it('never shows the purchases of the previous invoice when its own cannot be loaded', async () => {
    serve()
    const found = deferred<InvoiceView>()
    const latePurchases = deferred<PagedResponse<CardPurchaseListView>>()
    vi.mocked(invoicesApi.findById).mockImplementation((id) =>
      id === 'i-2' ? found.promise : Promise.resolve({ ...invoice, id }),
    )
    vi.mocked(cardPurchasesApi.findAll).mockImplementation((query) =>
      query.invoice === 'i-1' ? latePurchases.promise : Promise.reject(problem(500)),
    )
    const { wrapper } = await mountInvoice('i-1')

    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()
    latePurchases.resolve(pageOf([purchases[0]!]))
    await flushPromises()
    found.resolve({ ...invoice, id: 'i-2' })
    await flushPromises()

    expect(wrapper.text()).not.toContain('Casa')
  })

  it('shows the open invoice with its card, its total, its purchases and the three actions', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Visa Platinum ••1234')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe('Novembro de 2026')
    expect(wrapper.text()).toContain('Aberta')
    expect(headerActions(wrapper)).toEqual(['Importar fatura', 'Fechar fatura', 'Nova compra'])
    const summary = wrapper.find('[data-slot="summary"]').text()
    expect(summary).toMatch(/R\$\s700,50/)
    expect(summary).toContain('5')
    expect(summary).toContain('—')
    expect(wrapper.find('[data-slot="payment-bar"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="payment-link"]').exists()).toBe(false)
  })

  it('counts every purchase of the invoice, asking for all the pages', async () => {
    serve()
    vi.mocked(cardPurchasesApi.findAll)
      .mockResolvedValueOnce({
        content: purchases.slice(0, 3),
        page: { size: 100, number: 0, totalElements: 5, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        content: purchases.slice(3),
        page: { size: 100, number: 1, totalElements: 5, totalPages: 2 },
      })
    const { wrapper } = await mountView(
      InvoiceDetailView,
      'invoices',
      { id: 'i-1' },
      {},
      undefined,
      namedTestRoutes('purchases.create', 'purchases.detail', 'imports.create'),
    )

    expect(cardPurchasesApi.findAll).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-slot="summary"]').text()).toContain('5')
    expect(footer(wrapper)).toBe('5 compras')
  })

  it('opens with the groups closed, by cost center, with the biggest total first', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Data',
      'Compra',
      'Classificação',
      'Valor (R$)',
    ])
    expect(groupRows(wrapper).map((row) => words(row))).toEqual([
      'Casa 2 compras 340,00',
      'Carro 2 compras 300,50',
      'Lazer 1 compra 60,00',
    ])
    expect(groupRows(wrapper).map((row) => row.find('button').attributes('aria-expanded'))).toEqual(
      ['false', 'false', 'false'],
    )
    expect(purchaseRows(wrapper)).toHaveLength(0)
    expect(cardPurchasesApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ invoice: 'i-1', sort: 'purchasedOn,desc' }),
    )
    expect(footer(wrapper)).toBe('5 compras')
  })

  it('keeps the table header stuck under the top bar, with a single bottom border', async () => {
    const { wrapper } = await render()

    for (const header of wrapper.findAll('thead th')) {
      expect(header.classes()).toEqual(
        expect.arrayContaining(['sticky', 'top-14', 'border-b', 'bg-card']),
      )
    }
    expect(wrapper.find('[data-slot="table-container"]').exists()).toBe(false)
  })

  it('opens and closes a group from its row, showing the purchases by date, newest first', async () => {
    const { wrapper } = await render()

    await groupRows(wrapper)[1]!.trigger('click')

    expect(groupRows(wrapper)[1]!.find('button').attributes('aria-expanded')).toBe('true')
    expect(
      purchaseRows(wrapper).map((row) => row.findAll('td').map((cell) => words(cell))),
    ).toEqual([
      ['06/11/2026', 'Pósto Ipê', 'Transporte', '100,50'],
      ['04/11/2026', 'Posto', 'Transporte', '200,00'],
    ])

    await groupRows(wrapper)[1]!.find('button').trigger('click')

    expect(purchaseRows(wrapper)).toHaveLength(0)
  })

  it('opens every group with Expandir and closes them with Recolher', async () => {
    const { wrapper } = await render()

    expect(buttonWithText(wrapper, 'Expandir').exists()).toBe(true)
    await buttonWithText(wrapper, 'Expandir').trigger('click')

    expect(purchaseRows(wrapper)).toHaveLength(5)
    expect(buttonWithText(wrapper, 'Recolher').exists()).toBe(true)

    await buttonWithText(wrapper, 'Recolher').trigger('click')

    expect(purchaseRows(wrapper)).toHaveLength(0)
    expect(buttonWithText(wrapper, 'Expandir').exists()).toBe(true)
  })

  it('opens a purchase from its row', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Expandir').trigger('click')
    await purchaseRows(wrapper)[0]!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('purchases.detail')
    expect(router.currentRoute.value.params.id).toBe('cp-4')
  })

  it('badges the purchases born from a recurring with the installment or "recorrente"', async () => {
    const { wrapper } = await render({}, [
      {
        ...purchases[0]!,
        name: 'Celular novo 10/12',
        recurringMovement: { id: 'r-1', name: 'Celular novo', installment: 10, installments: 12 },
      },
      {
        ...purchases[0]!,
        id: 'cp-9',
        name: 'Streaming',
        recurringMovement: { id: 'r-2', name: 'Streaming', installment: 4, installments: null },
      },
      { ...purchases[0]!, id: 'cp-3', name: 'Padaria' },
    ])

    await buttonWithText(wrapper, 'Expandir').trigger('click')

    const rows = purchaseRows(wrapper)
    expect(rows.map((row) => row.findAll('td')[1]!.text())).toEqual([
      'Celular novo 10/12',
      'Streaming recorrente',
      'Padaria',
    ])
    expect(rows[0]!.find('[data-slot="installment"]').text()).toBe('10/12')
    expect(rows[1]!.find('[data-slot="installment"]').text()).toBe('recorrente')
    expect(rows[2]!.find('[data-slot="installment"]').exists()).toBe(false)
  })

  describe('subtotals', () => {
    it('summarizes by cost center with the count, the total and the share bar', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="subtotals"] h2').text()).toBe('Subtotais')
      expect(subtotalTexts(wrapper)).toEqual([
        'Casa 2 compras R$ 340,00',
        'Carro 2 compras R$ 300,50',
        'Lazer 1 compra R$ 60,00',
      ])
      const widths = wrapper
        .findAll('[data-slot="subtotal-bar"]')
        .map((bar) => Number.parseFloat(bar.attributes('style')!.replace('width:', '')))
      expect(widths[0]).toBe(100)
      expect(widths[1]).toBeCloseTo(88.38, 1)
      expect(widths[2]).toBeCloseTo(17.65, 1)
      expect(
        wrapper.find('[role="group"][aria-label="Subtotais por"]').findAll('button').length,
      ).toBe(2)
      expect(subtotalRows(wrapper).every((row) => row.attributes('aria-pressed') === 'false')).toBe(
        true,
      )
    })

    it('filters by a row, marking it and opening the groups, and goes back when clicked again', async () => {
      const { wrapper, router } = await render()

      await subtotalRows(wrapper)[1]!.trigger('click')
      await flushPromises()

      expect(subtotalRows(wrapper)[1]!.attributes('aria-pressed')).toBe('true')
      expect(wrapper.findAllComponents(FilterSelect)[0]!.props('modelValue')).toBe('cc-2')
      expect(groupRows(wrapper).map((row) => words(row))).toEqual(['Carro 2 compras 300,50'])
      expect(purchaseRows(wrapper)).toHaveLength(2)
      expect(footer(wrapper)).toMatch(/^2 de 5 compras · R\$\s300,50$/)
      expect(router.currentRoute.value.query).toEqual({ costCenter: 'cc-2' })

      await subtotalRows(wrapper)[1]!.trigger('click')
      await flushPromises()

      expect(subtotalRows(wrapper)[1]!.attributes('aria-pressed')).toBe('false')
      expect(purchaseRows(wrapper)).toHaveLength(0)
      expect(groupRows(wrapper)).toHaveLength(3)
      expect(footer(wrapper)).toBe('5 compras')
      expect(router.currentRoute.value.query).toEqual({})
    })

    it('keeps the other items beside the filtered one and follows the other dimension and the search', async () => {
      const { wrapper } = await render()

      await choose(wrapper, 1, 'cl-2')

      expect(subtotalTexts(wrapper)).toEqual(['Carro 2 compras R$ 300,50'])

      await choose(wrapper, 1, '')
      await choose(wrapper, 0, 'cc-1')

      expect(subtotalTexts(wrapper)).toEqual([
        'Casa 2 compras R$ 340,00',
        'Carro 2 compras R$ 300,50',
        'Lazer 1 compra R$ 60,00',
      ])

      await search(wrapper, 'posto')

      expect(subtotalTexts(wrapper)).toEqual(['Carro 2 compras R$ 300,50'])
      expect(footer(wrapper)).toBe('0 de 5 compras · R$ 0,00')
    })

    it('groups the table by classification when the selector changes, and keeps that in the URL', async () => {
      const { wrapper, router } = await render()

      await buttonWithText(wrapper, 'Classificação').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ groupBy: 'classification' })
      expect(subtotalTexts(wrapper)).toEqual([
        'Mercado 2 compras R$ 340,00',
        'Transporte 2 compras R$ 300,50',
        'Cultura 1 compra R$ 60,00',
      ])
      expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
        'Data',
        'Compra',
        'Centro de custo',
        'Valor (R$)',
      ])
      expect(groupRows(wrapper)).toHaveLength(3)
      expect(purchaseRows(wrapper)).toHaveLength(0)

      await buttonWithText(wrapper, 'Centro de custo').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
    })

    it('says so when no purchase is left to add up', async () => {
      const { wrapper } = await render()

      await search(wrapper, 'inexistente')

      expect(wrapper.find('[data-slot="no-subtotals"]').text()).toBe('Nenhuma compra')
    })

    it('shows the five biggest on the phone and every one on request', async () => {
      useCompactViewport(true)
      const { wrapper } = await render({}, manyPurchases)

      expect(subtotalRows(wrapper)).toHaveLength(5)
      await buttonWithText(wrapper, 'Mostrar todos (7)').trigger('click')

      expect(subtotalRows(wrapper)).toHaveLength(7)
      await buttonWithText(wrapper, 'Mostrar menos').trigger('click')

      expect(subtotalRows(wrapper)).toHaveLength(5)

      await buttonWithText(wrapper, 'Mostrar todos (7)').trigger('click')
      await buttonWithText(wrapper, 'Classificação').trigger('click')
      await flushPromises()

      expect(wrapper.text()).not.toContain('Mostrar todos')
    })

    it('shows every row on the desktop, without the toggle', async () => {
      const { wrapper } = await render({}, manyPurchases)

      expect(subtotalRows(wrapper)).toHaveLength(7)
      expect(wrapper.text()).not.toContain('Mostrar todos')
    })
  })

  describe('search and filters', () => {
    it('lists the cost centers and the classifications of the invoice, alphabetically', async () => {
      const { wrapper } = await render()
      const selects = wrapper.findAllComponents(FilterSelect)

      expect(selects[0]!.props('options')).toEqual([
        { value: 'cc-2', label: 'Carro' },
        { value: 'cc-1', label: 'Casa' },
        { value: 'cc-3', label: 'Lazer' },
      ])
      expect(selects[0]!.props('noneLabel')).toBe('Todos os centros de custo')
      expect(selects[0]!.props('label')).toBe('Centro de custo')
      expect(selects[1]!.props('noneLabel')).toBe('Todas as classificações')
      expect(selects[1]!.props('label')).toBe('Classificação')
      expect(selects[1]!.props('options')).toEqual([
        { value: 'cl-3', label: 'Cultura' },
        { value: 'cl-1', label: 'Mercado' },
        { value: 'cl-2', label: 'Transporte' },
      ])
      expect(wrapper.find('input[type="search"]').attributes('placeholder')).toBe('Nome da compra')
      expect(wrapper.text()).not.toContain('Limpar')
    })

    it('searches only on Enter or on the magnifier, ignoring case and accents, and opens the groups', async () => {
      const { wrapper, router } = await render()

      await wrapper.find('input[type="search"]').setValue('posto')
      expect(purchaseRows(wrapper)).toHaveLength(0)
      expect(groupRows(wrapper)).toHaveLength(3)

      await wrapper.find('form[role="search"]').trigger('submit')
      await flushPromises()

      expect(purchaseRows(wrapper).map((row) => row.findAll('td')[1]!.text())).toEqual([
        'Pósto Ipê',
        'Posto',
      ])
      expect(footer(wrapper)).toMatch(/^2 de 5 compras · R\$\s300,50$/)
      expect(router.currentRoute.value.query).toEqual({ filter: 'posto' })
      expect(buttonWithText(wrapper, 'Recolher').exists()).toBe(true)

      await search(wrapper, 'PÓSTO IPE')

      expect(purchaseRows(wrapper)).toHaveLength(1)
    })

    it('clears only the text with the X, closing the groups when nothing is left', async () => {
      const { wrapper, router } = await render()
      await choose(wrapper, 0, 'cc-2')
      await search(wrapper, 'posto')

      await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ costCenter: 'cc-2' })
      expect(purchaseRows(wrapper)).toHaveLength(2)

      await choose(wrapper, 0, '')

      expect(purchaseRows(wrapper)).toHaveLength(0)
    })

    it('clears the search and both filters with Limpar, keeping the dimension', async () => {
      const { wrapper, router } = await render()
      await buttonWithText(wrapper, 'Classificação').trigger('click')
      await choose(wrapper, 0, 'cc-2')
      await choose(wrapper, 1, 'cl-2')
      await search(wrapper, 'posto')
      expect(router.currentRoute.value.query).toEqual({
        costCenter: 'cc-2',
        classification: 'cl-2',
        filter: 'posto',
        groupBy: 'classification',
      })

      await buttonWithText(wrapper, 'Limpar').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ groupBy: 'classification' })
      expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('')
      expect(purchaseRows(wrapper)).toHaveLength(0)
      expect(wrapper.text()).not.toContain('Limpar')
    })

    it('clears the filters without a dimension in the URL too', async () => {
      const { wrapper, router } = await render()
      await choose(wrapper, 0, 'cc-2')

      await buttonWithText(wrapper, 'Limpar').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
    })

    it('marks a select with a value with the primary border', async () => {
      const { wrapper } = await render()

      await choose(wrapper, 0, 'cc-2')

      const triggers = wrapper.findAll('[data-slot="select-trigger"]')
      expect(triggers[0]!.classes()).toContain('border-primary')
      expect(triggers[1]!.classes()).not.toContain('border-primary')
    })

    it('shows the empty result inside the table card, with the search or with the filters', async () => {
      const { wrapper } = await render()

      await search(wrapper, 'inexistente')

      const empty = wrapper.find('[data-slot="no-result"]')
      expect(empty.text()).toContain('Nenhuma compra encontrada')
      expect(empty.text()).toContain('para “inexistente”')
      expect(
        wrapper.find('[data-slot="purchases-card"]').find('[data-slot="no-result"]').exists(),
      ).toBe(true)
      expect(wrapper.find('button[aria-label="Expandir"]').exists()).toBe(false)
      expect(wrapper.find('button[aria-label="Recolher"]').exists()).toBe(false)

      await wrapper.find('[data-slot="no-result"] button').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-slot="no-result"]').exists()).toBe(false)

      await choose(wrapper, 0, 'cc-1')
      await choose(wrapper, 1, 'cl-2')

      expect(wrapper.find('[data-slot="no-result"]').text()).toContain('com esses filtros')
    })

    it('puts the expand button before the search and the filters on the phone, icon only', async () => {
      useCompactViewport(true)
      const { wrapper } = await render()

      const toggle = wrapper.find('button[aria-label="Expandir"]')
      expect(toggle.classes()).toContain('max-md:w-10')
      expect(toggle.find('span').classes()).toContain('max-md:hidden')
      const bar = wrapper.find('[data-slot="filters"]')
      expect(bar.element.firstElementChild).toBe(toggle.element)
      expect(bar.find('form').element.previousElementSibling).toBe(toggle.element)
    })
  })

  describe('url', () => {
    it('opens like the link says: search, filters, dimension, and the groups open', async () => {
      const { wrapper } = await render(
        {},
        purchases,
        '/invoices/i-1/detail?filter=posto&costCenter=cc-2&classification=cl-2&groupBy=classification',
      )

      expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('posto')
      expect(wrapper.findAllComponents(FilterSelect)[0]!.props('modelValue')).toBe('cc-2')
      expect(wrapper.findAllComponents(FilterSelect)[1]!.props('modelValue')).toBe('cl-2')
      expect(groupRows(wrapper).map((row) => words(row))).toEqual(['Transporte 2 compras 300,50'])
      expect(purchaseRows(wrapper)).toHaveLength(2)
      expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
        'Data',
        'Compra',
        'Centro de custo',
        'Valor (R$)',
      ])
    })

    it('ignores a filter that is not on the invoice and a dimension it does not know', async () => {
      const { wrapper } = await render(
        {},
        purchases,
        '/invoices/i-1/detail?costCenter=ghost&groupBy=other',
      )

      expect(wrapper.findAllComponents(FilterSelect)[0]!.props('modelValue')).toBe('')
      expect(groupRows(wrapper)).toHaveLength(3)
      expect(purchaseRows(wrapper)).toHaveLength(0)
      expect(wrapper.text()).not.toContain('Limpar')
      expect(wrapper.findAll('thead th')[2]!.text()).toBe('Classificação')
    })

    it('follows the link when it changes from outside', async () => {
      const { wrapper, router } = await render({}, purchases, '/invoices/i-1/detail')

      await router.replace({ path: '/invoices/i-1/detail', query: { filter: 'mercado' } })
      await flushPromises()

      expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('mercado')
      expect(purchaseRows(wrapper)).toHaveLength(1)
    })

    it('opens another invoice with the search and the filters its link says, following the link from there', async () => {
      const { wrapper, router } = await render({}, purchases, '/invoices/i-1/detail')
      await choose(wrapper, 0, 'cc-2')
      await search(wrapper, 'posto')

      await router.push('/invoices/i-2/detail?filter=mercado&groupBy=classification')
      await wrapper.setProps({ id: 'i-2' })
      await flushPromises()

      expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('mercado')
      expect(wrapper.findAllComponents(FilterSelect)[0]!.props('modelValue')).toBe('')
      expect(purchaseRows(wrapper)).toHaveLength(1)
      expect(router.currentRoute.value.query).toEqual({
        filter: 'mercado',
        groupBy: 'classification',
      })

      await router.replace({ path: '/invoices/i-2/detail', query: { filter: 'padaria' } })
      await flushPromises()

      expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('padaria')
    })

    it('drops a filter that is not on the invoice from the link when another one changes', async () => {
      const { wrapper, router } = await render(
        {},
        purchases,
        '/invoices/i-1/detail?costCenter=ghost&classification=ghost',
      )

      await choose(wrapper, 1, 'cl-2')

      expect(router.currentRoute.value.query).toEqual({ classification: 'cl-2' })
    })
  })

  describe('phone', () => {
    it('lists the groups and the purchases compactly, with the date and the other dimension underneath', async () => {
      useCompactViewport(true)
      const { wrapper } = await render()

      expect(wrapper.find('table').exists()).toBe(false)
      expect(groupRows(wrapper).map((row) => words(row))).toEqual([
        'Casa 2 340,00',
        'Carro 2 300,50',
        'Lazer 1 60,00',
      ])

      await groupRows(wrapper)[1]!.trigger('click')

      expect(purchaseRows(wrapper).map((row) => words(row))).toEqual([
        'Pósto Ipê 100,50 06/11/2026 · Transporte',
        'Posto 200,00 04/11/2026 · Transporte',
      ])
      expect(groupRows(wrapper)[1]!.find('button').attributes('aria-expanded')).toBe('true')

      await purchaseRows(wrapper)[0]!.trigger('click')
      await flushPromises()
    })

    it('opens a purchase and badges the installments on the phone', async () => {
      useCompactViewport(true)
      const { wrapper, router } = await render({}, [
        {
          ...purchases[0]!,
          recurringMovement: { id: 'r-1', name: 'Mercado', installment: 3, installments: 12 },
        },
      ])

      await buttonWithText(wrapper, 'Expandir').trigger('click')

      expect(purchaseRows(wrapper)[0]!.find('[data-slot="installment"]').text()).toBe('3/12')
      await purchaseRows(wrapper)[0]!.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.params.id).toBe('cp-1')
    })
  })

  it('offers a new purchase and the import for the card and the period', async () => {
    const { wrapper } = await render()

    const purchase = wrapper.findAll('a').find((candidate) => candidate.text() === 'Nova compra')!
    expect(purchase.attributes('href')).toBe('/__purchases.create?card=c-1&period=p-11')
    const importation = wrapper
      .findAll('a')
      .find((candidate) => candidate.text() === 'Importar fatura')!
    expect(importation.attributes('href')).toBe('/__imports.create?card=c-1&period=p-11')
  })

  it('says when there are no purchases and offers the first one while the invoice is open', async () => {
    const { wrapper } = await render({}, [])

    const empty = wrapper.find('[data-slot="no-purchases"]')
    expect(empty.text()).toContain('Nenhuma compra nesta fatura')
    expect(empty.find('a').text()).toBe('Nova compra')
    expect(empty.findAll('svg')).toHaveLength(1)
    expect(empty.classes()).toContain('py-8')
    expect(wrapper.find('tbody').exists()).toBe(false)
    expect(wrapper.find('[data-slot="subtotals"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="filters"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="purchases-footer"]').exists()).toBe(false)
  })

  it('offers nothing to add to a closed invoice without purchases', async () => {
    const { wrapper } = await render({ status: 'CLOSED' }, [])

    expect(wrapper.find('[data-slot="no-purchases"]').find('a').exists()).toBe(false)
    expect(wrapper.find('[data-slot="no-purchases"]').text()).toContain(
      'Nenhuma compra nesta fatura',
    )
  })

  it('offers no close on an open invoice without purchases', async () => {
    const { wrapper } = await render({ purchaseCount: 0 }, [])

    expect(headerActions(wrapper)).toEqual(['Importar fatura', 'Nova compra'])
  })

  it('names the month of the title after the end of the period, in the language of the user', async () => {
    const { wrapper } = await render()
    i18n.global.locale.value = 'en-US'
    await flushPromises()

    await buttonWithText(wrapper, 'Close invoice').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(CloseInvoiceDialog).props('title')).toBe(
      'Close the November invoice of Visa Platinum?',
    )
  })

  it('previews the close with the month, the due date and the wallet, then closes and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.close).mockResolvedValue({ ...invoice, status: 'CLOSED' })

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await flushPromises()

    const dialog = wrapper.findComponent(CloseInvoiceDialog)
    expect(dialog.props()).toMatchObject({
      open: true,
      title: 'Fechar a fatura de Novembro, Visa Platinum?',
      purchases: 5,
      value: 700.5,
      dueDate: '2026-12-10',
      walletName: 'Conta corrente',
    })
    const loads = vi.mocked(invoicesApi.findById).mock.calls.length

    dialog.vm.$emit('confirm')
    await flushPromises()

    expect(invoicesApi.close).toHaveBeenCalledWith('i-1')
    expect(toast.success).toHaveBeenCalledWith('Fatura fechada', {
      description: 'Pagamento de fatura de R$\u00a0700,50 gerado, em aberto.',
      duration: 4000,
    })
    expect(vi.mocked(invoicesApi.findById).mock.calls.length).toBeGreaterThan(loads)
    expect(dialog.props('open')).toBe(false)
  })

  it('keeps the dialog open and shows why the close failed', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.close).mockRejectedValue(problem(422))

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await flushPromises()
    wrapper.findComponent(CloseInvoiceDialog).vm.$emit('confirm')
    await flushPromises()

    expect(wrapper.findComponent(CloseInvoiceDialog).props('open')).toBe(true)
    expect(wrapper.findComponent(CloseInvoiceDialog).props('messages')).toHaveLength(1)
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('closes the dialog without closing the invoice', async () => {
    const { wrapper } = await render()

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await flushPromises()
    wrapper.findComponent(CloseInvoiceDialog).vm.$emit('close')
    await flushPromises()

    expect(wrapper.findComponent(CloseInvoiceDialog).props('open')).toBe(false)
    expect(invoicesApi.close).not.toHaveBeenCalled()
  })

  it('shows the due date of a closed invoice with the year, and the dash on an open one', async () => {
    const { wrapper } = await render({ status: 'CLOSED', dueDate: '2026-12-10', payment })

    expect(wrapper.find('[data-slot="summary"]').text()).toContain('10/12/2026')
  })

  it('shows a dash when a closed invoice has no due date', async () => {
    const { wrapper } = await render({ status: 'CLOSED' })

    expect(wrapper.find('[data-slot="summary"]').text()).toContain('—')
  })

  it('gives the header buttons the whole width on the phone, and no summary card two columns', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('[data-slot="page-actions"]').classes()).toContain('max-md:w-full')
    for (const action of wrapper.find('[data-slot="page-actions"]').findAll('a, button')) {
      expect(action.classes()).toContain('max-md:flex-1')
    }

    const cards = wrapper.find('[data-slot="summary"]').findAll('[data-slot="card"]')
    expect(cards).toHaveLength(3)
    for (const card of cards) {
      expect(card.classes()).not.toContain('col-span-2')
    }
  })

  describe('closed invoice', () => {
    it('shows the payment in the list footer, with a link, and no separate bar', async () => {
      const { wrapper } = await render({ status: 'CLOSED', dueDate: '2026-12-10', payment })

      const link = wrapper.find('[data-slot="payment-link"]')
      expect(words(link)).toBe('Pago no movimento: Pagamento de fatura, Visa Platinum')
      expect(link.find('a').attributes('href')).toBe('/__movements.detail/m-1')
      expect(footer(wrapper)).toContain('5 compras')
      expect(wrapper.find('[data-slot="payment-bar"]').exists()).toBe(false)
    })

    it('keeps the payment link and moves the deletion into the "…" menu, with confirmation', async () => {
      const { wrapper, router } = await render({
        status: 'CLOSED',
        dueDate: '2026-12-10',
        payment,
      })

      expect(headerActions(wrapper)).toEqual(['Ver pagamento de fatura', 'Mais ações'])
      expect(wrapper.text()).not.toContain('Excluir pagamento de fatura')
      const link = wrapper
        .findAll('a')
        .find((candidate) => candidate.text() === 'Ver pagamento de fatura')!
      expect(link.attributes('href')).toBe('/__movements.detail/m-1')

      vi.mocked(movementsApi.remove).mockResolvedValue(undefined)
      const dialog = useConfirmDialog()
      await wrapper.find('button[aria-label="Mais ações"]').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      const item = document.body.querySelector<HTMLElement>('[role="menuitem"]')!
      expect(item.textContent?.trim()).toBe('Excluir pagamento de fatura')
      expect(item.getAttribute('data-variant')).toBe('destructive')
      item.click()
      await flushPromises()

      expect(dialog.state.options.title).toBe('Excluir o pagamento de fatura?')
      expect(dialog.state.options.description).toBe(
        'Excluir o pagamento reabre a fatura de Visa Platinum.',
      )
      expect(dialog.state.options.confirmLabel).toBe('Excluir e reabrir')
      dialog.accept()
      await flushPromises()

      expect(movementsApi.remove).toHaveBeenCalledWith('m-1')
      expect(toast.success).toHaveBeenCalledWith('Fatura reaberta', {
        description: 'O pagamento de fatura foi excluído.',
        duration: 4000,
      })
      expect(router.currentRoute.value.name).not.toBe('movements.detail')
    })

    it('does not delete when the deletion is not confirmed', async () => {
      const { wrapper } = await render({ status: 'CLOSED', payment })

      await chooseRowAction(wrapper, 0, 'Excluir pagamento de fatura')
      useConfirmDialog().cancel()
      await flushPromises()

      expect(movementsApi.remove).not.toHaveBeenCalled()
    })
  })

  it('offers only the link to the payment of a paid invoice, with no "…" menu', async () => {
    const { wrapper } = await render({ status: 'PAID', payment })

    expect(headerActions(wrapper)).toEqual(['Ver pagamento de fatura'])
    expect(wrapper.text()).toContain('Paga')
    expect(wrapper.find('[data-slot="payment-link"]').exists()).toBe(true)
  })

  it('has no payment links and no menu when the invoice has no payment', async () => {
    const { wrapper } = await render({ status: 'CLOSED' })

    expect(wrapper.find('[data-slot="page-actions"]').text()).toBe('')
    expect(wrapper.find('button[aria-label="Mais ações"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="payment-link"]').exists()).toBe(false)
  })

  it('does not show the purchases of the previous invoice while the other one loads', async () => {
    const { wrapper } = await render()
    expect(subtotalRows(wrapper)).toHaveLength(3)
    vi.mocked(cardPurchasesApi.findAll).mockReturnValue(new Promise(() => undefined))

    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()

    expect(subtotalRows(wrapper)).toHaveLength(0)
    expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(true)
  })

  describe('while the purchases load', () => {
    function holdPurchases() {
      let release: (value: ReturnType<typeof pageOf<CardPurchaseListView>>) => void = () =>
        undefined
      vi.mocked(cardPurchasesApi.findAll).mockReturnValue(
        new Promise((resolve) => {
          release = resolve
        }),
      )
      return (list: CardPurchaseListView[]) => release(pageOf(list))
    }

    it('shows the skeleton instead of the empty state, the subtotals, the filters and the table', async () => {
      serve({ purchaseCount: 9 })
      holdPurchases()

      const { wrapper } = await mountInvoice('i-1')

      expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(true)
      expect(wrapper.find('[data-slot="no-purchases"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="subtotals"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="filters"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="purchases-card"]').exists()).toBe(false)
    })

    it('counts the purchases of the invoice until the list arrives', async () => {
      serve({ purchaseCount: 9 })
      const release = holdPurchases()

      const { wrapper } = await mountInvoice('i-1')
      expect(words(wrapper.find('[data-slot="summary"]'))).toContain('Compras 9')

      release(purchases)
      await flushPromises()

      expect(words(wrapper.find('[data-slot="summary"]'))).toContain('Compras 5')
    })

    it('replaces the skeleton with the table once the list arrives', async () => {
      serve()
      const release = holdPurchases()

      const { wrapper } = await mountInvoice('i-1')
      release(purchases)
      await flushPromises()

      expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(false)
      expect(subtotalRows(wrapper)).toHaveLength(3)
    })

    it('shows the empty state only after the load finished without purchases', async () => {
      serve({ purchaseCount: 0 })
      const release = holdPurchases()

      const { wrapper } = await mountInvoice('i-1')
      expect(wrapper.find('[data-slot="no-purchases"]').exists()).toBe(false)

      release([])
      await flushPromises()

      expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="no-purchases"]').exists()).toBe(true)
    })

    it('drops the skeleton when the purchases cannot be loaded', async () => {
      serve()
      vi.mocked(cardPurchasesApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountInvoice('i-1')

      expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(false)
    })

    it('keeps the table on screen while the purchases are reloaded', async () => {
      const { wrapper } = await render()
      vi.mocked(invoicesApi.close).mockResolvedValue({ ...invoice, status: 'CLOSED' })
      vi.mocked(cardPurchasesApi.findAll).mockReturnValue(new Promise(() => undefined))

      await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
      await flushPromises()
      wrapper.findComponent(CloseInvoiceDialog).vm.$emit('confirm')
      await flushPromises()

      expect(wrapper.find('[data-slot="purchases-skeleton"]').exists()).toBe(false)
      expect(subtotalRows(wrapper)).toHaveLength(3)
    })
  })

  it('loads the other invoice when the id changes', async () => {
    const { wrapper } = await render()

    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()

    expect(invoicesApi.findById).toHaveBeenLastCalledWith('i-2')
    expect(cardPurchasesApi.findAll).toHaveBeenLastCalledWith(
      expect.objectContaining({ invoice: 'i-2' }),
    )
  })

  it('shows the server error when the invoice cannot be loaded', async () => {
    serve()
    vi.mocked(invoicesApi.findById).mockRejectedValue(problem(404))

    const { wrapper } = await mountView(InvoiceDetailView, 'invoices', { id: 'i-9' })

    expect(wrapper.find('h1').text()).toBe('Detalhando fatura')
    expect(wrapper.find('[role="alert"]').text()).toContain('O recurso solicitado não existe')
  })

  it('asks for the purchases without waiting for the invoice', async () => {
    vi.mocked(invoicesApi.findById).mockReturnValueOnce(new Promise(() => {}))

    await render()

    expect(cardPurchasesApi.findAll).toHaveBeenCalledTimes(1)
  })

  it('keeps quiet about the purchases of an invoice that was not found', async () => {
    const refused = problem(404)
    vi.mocked(invoicesApi.findById).mockRejectedValueOnce(problem(404))
    vi.mocked(cardPurchasesApi.findAll).mockRejectedValueOnce(refused)

    await render()
    await flushPromises()

    expect(isHandled(refused)).toBe(true)
  })
})

describe('InvoiceDetailView answers that arrive after leaving the invoice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    useCompactViewport(false)
  })

  it('leaves the next invoice on screen when the cancelled closing answers late', async () => {
    const { wrapper } = await render()
    const late = deferred<InvoiceView>()
    vi.mocked(invoicesApi.close).mockReturnValue(late.promise)

    await buttonWithText(wrapper, 'Fechar fatura').trigger('click')
    await flushPromises()
    const dialog = wrapper.findComponent(CloseInvoiceDialog)
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('close')
    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()
    late.resolve({ ...invoice, status: 'CLOSED' })
    await flushPromises()

    expect(wrapper.find('[data-slot="summary"]').exists()).toBe(true)
    expect(invoicesApi.findById).toHaveBeenLastCalledWith('i-2')
  })

  it('leaves the next invoice on screen when the payment deletion answers late', async () => {
    const { wrapper } = await render({ status: 'CLOSED', dueDate: '2026-12-10', payment })
    const late = deferred<void>()
    vi.mocked(movementsApi.remove).mockReturnValue(late.promise)

    await wrapper.find('button[aria-label="Mais ações"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    document.body.querySelector<HTMLElement>('[role="menuitem"]')!.click()
    await flushPromises()
    useConfirmDialog().accept()
    await flushPromises()
    await wrapper.setProps({ id: 'i-2' })
    await flushPromises()
    late.resolve()
    await flushPromises()

    expect(movementsApi.remove).toHaveBeenCalled()
    expect(wrapper.find('[data-slot="summary"]').exists()).toBe(true)
    expect(invoicesApi.findById).toHaveBeenLastCalledWith('i-2')
  })

  it('leaves the failure of a deletion left behind to the general notice', async () => {
    const { wrapper } = await render({ status: 'CLOSED', dueDate: '2026-12-10', payment })
    const late = deferred<void>()
    const refused = problem(500)
    vi.mocked(movementsApi.remove).mockReturnValue(late.promise)

    await wrapper.find('button[aria-label="Mais ações"]').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    document.body.querySelector<HTMLElement>('[role="menuitem"]')!.click()
    await flushPromises()
    useConfirmDialog().accept()
    await flushPromises()
    wrapper.unmount()
    late.reject(refused)
    await flushPromises()

    expect(isHandled(refused)).toBe(false)
  })
})

describe('InvoiceDetailView when a load fails', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it.each([
    ['the invoice', () => vi.mocked(invoicesApi.findById).mockRejectedValueOnce(problem(500))],
    [
      'the purchases',
      () => vi.mocked(cardPurchasesApi.findAll).mockRejectedValueOnce(problem(500)),
    ],
  ])('shows the failure to load %s once, in place of the content', async (_, fail) => {
    serve()
    fail()
    const { wrapper } = await mountInvoice('i-1')

    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
    expect(wrapper.find('[data-slot="no-purchases"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="purchases-card"]').exists()).toBe(false)

    await buttonWithText(wrapper, 'Tentar de novo').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="purchases-card"]').exists()).toBe(true)
  })

  it('counts the purchases of the invoice when the list of them fails', async () => {
    serve()
    vi.mocked(cardPurchasesApi.findAll).mockRejectedValue(problem(500))
    const { wrapper } = await mountInvoice('i-1')

    expect(words(wrapper.find('[data-slot="summary"]'))).toContain('Compras 5')
  })
})

describe('InvoiceDetailView with a refund', () => {
  const refunded = [
    purchase(
      'r-1',
      'Recarga do carro',
      150,
      '2026-11-02',
      ['cc-2', 'Carro'],
      ['cl-2', 'Transporte'],
    ),
    purchase(
      'r-2',
      'Estorno da recarga',
      -100,
      '2026-11-03',
      ['cc-2', 'Carro'],
      ['cl-2', 'Transporte'],
    ),
    purchase(
      'r-3',
      'Estorno da garantia',
      -40,
      '2026-11-04',
      ['cc-4', 'Aluguéis'],
      ['cl-4', 'Serviços'],
    ),
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    useCompactViewport(false)
  })

  afterEach(() => {
    useCompactViewport(false)
  })

  it.each([
    ['a wide screen', false],
    ['a phone', true],
  ])('writes the refund with a minus sign and discounts it, on %s', async (_, phone) => {
    useCompactViewport(phone)
    const { wrapper } = await render({ value: 10, purchaseCount: 3 }, refunded)

    await buttonWithText(wrapper, 'Expandir').trigger('click')

    const groups = groupRows(wrapper).map((row) => words(row))
    expect(groups[0]).toMatch(/^Carro 2( compras)? 50,00$/)
    expect(groups[1]).toMatch(/^Aluguéis 1( compra)? − 40,00$/)
    expect(words(purchaseRows(wrapper)[0]!)).toContain('− 100,00')
    expect(words(purchaseRows(wrapper)[1]!)).not.toContain('−')
    expect(words(purchaseRows(wrapper)[2]!)).toContain('− 40,00')
  })

  it('leaves the bar of a negative subtotal empty', async () => {
    const { wrapper } = await render({ value: 10, purchaseCount: 3 }, refunded)

    expect(subtotalTexts(wrapper)).toEqual([
      'Carro 2 compras R$ 50,00',
      'Aluguéis 1 compra − R$ 40,00',
    ])
    expect(
      wrapper.findAll('[data-slot="subtotal-bar"]').map((bar) => bar.attributes('style')),
    ).toEqual(['width: 100%;', 'width: 0%;'])
  })

  it('writes a negative filtered sum with a minus sign', async () => {
    const { wrapper } = await render({ value: 10, purchaseCount: 3 }, refunded)

    await choose(wrapper, 0, 'cc-4')

    expect(footer(wrapper)).toBe('1 de 3 compras · − R$ 40,00')
  })

  it('writes the negative total of the invoice with a minus sign', async () => {
    const { wrapper } = await render({ value: -40, purchaseCount: 1 }, [refunded[2]!])

    const summaries = wrapper.findAll('[data-slot="summary-value"]').map((value) => words(value))
    expect(summaries).toContain('− R$ 40,00')
  })
})
