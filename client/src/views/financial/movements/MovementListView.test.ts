import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import {
  financialCardsApi,
  financialClassificationsApi,
  financialCostCentersApi,
} from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { movementsApi } from '@/api/movements'
import { walletBalancesApi } from '@/api/walletBalances'
import ContextSelect from '@/components/listing/ContextSelect.vue'
import BatchPaymentDialog from '@/components/movements/BatchPaymentDialog.vue'
import InformValueDialog from '@/components/movements/InformValueDialog.vue'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import UndoPaymentDialog from '@/components/movements/UndoPaymentDialog.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import {
  buttonWithText,
  chooseRowAction,
  listingCalls,
  mountView,
  pageOf,
  problem,
  settle,
  useCompactViewport,
} from '@/test/crud'
import { deferred } from '@/test/deferred'
import { isHandled } from '@/utils/handledErrors'
import type {
  ClassificationListView,
  CostCenterListView,
  FinancialPeriodListView,
  FinancialPeriodResultView,
  MovementListView,
  MovementQuery,
  MovementView,
  PagedResponse,
} from '@/types'
import MovementListViewUnderTest from '@/views/financial/movements/MovementListView.vue'

vi.mock('@/api/financialLookups')
vi.mock('@/api/movements')
vi.mock('@/api/financialPeriods')
vi.mock('@/api/walletBalances')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const november: FinancialPeriodListView = {
  id: 'p-11',
  name: 'Novembro',
  startingAt: '2026-11-01',
  endingAt: '2026-11-30',
  status: 'OPEN',
  expired: false,
  reopenable: false,
  result: null,
}
const october: FinancialPeriodListView = {
  id: 'p-10',
  name: 'Outubro',
  startingAt: '2026-10-01',
  endingAt: '2026-10-31',
  status: 'OPEN',
  expired: true,
  reopenable: false,
  result: null,
}
const september: FinancialPeriodListView = {
  id: 'p-09',
  name: 'Setembro',
  startingAt: '2026-09-01',
  endingAt: '2026-09-30',
  status: 'CLOSED',
  expired: false,
  reopenable: false,
  result: null,
}

const costCenters = [{ id: 'cc-1', name: 'Casa', fullName: 'Casa' }] as CostCenterListView[]
const classifications = [
  { id: 'cl-1', name: 'Moradia', type: 'EXPENSE', active: true },
  { id: 'cl-2', name: 'Salário', type: 'INCOME', active: true },
] as ClassificationListView[]

const period = { id: 'p-11', name: 'Novembro', status: 'OPEN', expired: false } as const
const house = { id: 'cc-1', name: 'Casa', fullName: 'Casa' }
const housing = { id: 'cl-1', name: 'Moradia', type: 'EXPENSE' } as const
const salary = { id: 'cl-2', name: 'Salário', type: 'INCOME' } as const

const movements: MovementListView[] = [
  {
    id: 'm-1',
    name: 'Conta de água',
    type: 'EXPENSE',
    value: 96.12,
    estimated: false,
    dueDate: '2026-11-20',
    status: 'OPEN',
    overdue: true,
    classification: housing,
    costCenter: house,
    financialPeriod: period,
    invoicePayment: false,
  },
  {
    id: 'm-2',
    name: 'Salário de novembro',
    type: 'INCOME',
    value: 8400,
    estimated: false,
    dueDate: '2026-11-05',
    status: 'PAID',
    overdue: false,
    classification: salary,
    costCenter: house,
    financialPeriod: period,
    invoicePayment: false,
  },
]

const paidMovement: MovementView = {
  id: 'm-2',
  name: 'Salário de novembro',
  type: 'INCOME',
  value: 8400,
  estimated: false,
  dueDate: '2026-11-05',
  status: 'PAID',
  overdue: false,
  classification: salary,
  costCenter: house,
  financialPeriod: period,
  description: null,
  payment: {
    paidOn: '2026-11-05',
    value: 8400,
    discount: 0,
    valuePaid: 8400,
    wallet: { id: 'w-1', name: 'Conta' },
    card: null,
  },
}

const COUNTS: Record<string, number> = { ALL: 2, OPEN: 1, PAID: 1 }

const periodResult: FinancialPeriodResultView = {
  revenues: 8400,
  expenses: 96.12,
  result: 8303.88,
  toPay: 1250.5,
  overdueExpenses: 2,
  paidOnCard: 0,
  recorded: false,
}

function serve(periods = [november, october], content = movements) {
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(periods))
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
    pageOf([{ id: 'w-1', name: 'Conta' }] as never[]),
  )
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(
    pageOf([{ id: 'c-1', name: 'Visa' }] as never[]),
  )
  vi.mocked(financialCostCentersApi.findAll).mockResolvedValue(pageOf(costCenters))
  vi.mocked(financialClassificationsApi.findAll).mockResolvedValue(pageOf(classifications))
  vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(periodResult)
  vi.mocked(movementsApi.findAll).mockImplementation((query: MovementQuery) =>
    Promise.resolve(
      query.size === 1
        ? pageOf([], COUNTS[query.statuses?.[0] ?? 'ALL'])
        : pageOf(content, content.length),
    ),
  )
  vi.mocked(movementsApi.counts).mockResolvedValue({ open: 1, paid: 1, total: 2 })
}

function listing() {
  return vi.mocked(movementsApi.findAll).mock.calls.filter(([query]) => query.size !== 1)
}

function lastListing() {
  return listing().slice(-1)[0]![0]
}

function previewCalls() {
  return vi.mocked(movementsApi.findAll).mock.calls.filter(([query]) => query.size === 1)
}

function countQueries() {
  return vi.mocked(movementsApi.counts).mock.calls.map(([query]) => query)
}

async function render(location?: string, periods = [november, october], content = movements) {
  serve(periods, content)
  return mountView(MovementListViewUnderTest, 'movements', {}, {}, location)
}

type Wrapper = Awaited<ReturnType<typeof render>>['wrapper']

function periodSelect(wrapper: Wrapper) {
  return wrapper.getComponent(ContextSelect)
}

function clearButton(wrapper: Wrapper) {
  return buttonWithText(wrapper, 'Limpar')
}

function wait(milliseconds: number) {
  return new Promise((done) => setTimeout(done, milliseconds))
}

function sheet() {
  return document.body.querySelector('[data-slot="advanced-filters-sheet"]')
}

function sheetButton(prefix: string) {
  return [...sheet()!.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
    button.textContent?.trim().startsWith(prefix),
  )!
}

function sheetField(label: string) {
  return sheet()!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
}

async function openSheet(wrapper: Wrapper) {
  await buttonWithText(wrapper, 'Filtros avançados').trigger('click')
  await flushPromises()
}

async function chooseType(label: string) {
  sheetButton(label).click()
  await flushPromises()
}

async function chooseInSheetCombobox(label: string, option: string) {
  sheet()!.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!.click()
  await flushPromises()
  const item = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (candidate) => candidate.textContent?.trim() === option,
  )!
  item.click()
  await flushPromises()
}

function optionsOfSheetCombobox() {
  return [...document.body.querySelectorAll('[role="option"]')].map((item) =>
    item.textContent?.trim(),
  )
}

async function applyInSheet() {
  sheetButton('Ver').click()
  await flushPromises()
}

function chipTexts(wrapper: Wrapper) {
  return wrapper.findAll('[data-slot="filter-chip"]').map((chip) => chip.text())
}

async function menuItems(wrapper: Awaited<ReturnType<typeof render>>['wrapper'], row: number) {
  await wrapper
    .findAll('button[aria-label="Mais ações"]')
    [row]!.trigger('keydown', { key: 'Enter' })
  await flushPromises()
  return [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
    item.textContent?.trim(),
  )
}

describe('MovementListView', () => {
  beforeEach(() => {
    vi.mocked(movementsApi.findById).mockResolvedValue({} as never)
    vi.clearAllMocks()
    document.body.replaceChildren()
    useCompactViewport(false)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
    useCompactViewport(false)
  })

  describe('listing', () => {
    it('keeps the rows of the last tab when the answer of an earlier one arrives late', async () => {
      const { wrapper } = await render()
      const paid = deferred<PagedResponse<MovementListView>>()
      vi.mocked(movementsApi.findAll)
        .mockReturnValueOnce(paid.promise)
        .mockResolvedValueOnce(pageOf([movements[0]!]))

      await buttonWithText(wrapper, 'Pagos').trigger('click')
      await flushPromises()
      await buttonWithText(wrapper, 'Em aberto').trigger('click')
      await flushPromises()
      paid.resolve(pageOf([movements[1]!]))
      await settle()

      const rows = wrapper.findAll('tbody tr')
      expect(rows).toHaveLength(1)
      expect(rows[0]!.text()).toContain('Conta de água')
    })

    it('opens on the period that contains today, ordered by the due date, and writes it to the URL', async () => {
      const { wrapper, router } = await render()

      expect(wrapper.find('h1').text()).toBe('Movimentos')
      expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
        'Receitas e despesas de Novembro.',
      )
      expect(listing()[0]![0]).toMatchObject({
        financialPeriods: ['p-11'],
        statuses: undefined,
        sort: 'dueDate,asc',
      })
      expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
      expect(financialPeriodsApi.findAll).toHaveBeenCalledTimes(1)
    })

    it('shows the columns of the mock with the cost center and the classification', async () => {
      const { wrapper } = await render()

      expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
        '',
        'Situação',
        'Nome',
        'Valor (R$)',
        'Vencimento',
        'Centro de custo',
        'Classificação',
        'Ações',
      ])
      const rows = wrapper.findAll('tbody tr')
      expect(rows).toHaveLength(2)
      expect(rows[0]!.text()).toContain('Conta de água')
      expect(rows[0]!.text()).toContain('20/11/2026')
      expect(rows[0]!.text()).toContain('Casa')
      expect(rows[0]!.text()).toContain('Moradia')
      expect(rows[0]!.text()).toContain('96,12')
      expect(rows[0]!.text()).toContain('Vencido há 1 dia')
      expect(rows[1]!.text()).toContain('Salário')
      expect(rows[1]!.text()).toContain('8.400,00')
      expect(rows[0]!.text()).not.toMatch(/[+−]/)
      expect(rows[1]!.text()).not.toMatch(/[+−]/)
      expect(rows[0]!.find('[data-slot="currency"]').attributes('data-direction')).toBe('expense')
      expect(rows[1]!.find('[data-slot="currency"]').attributes('data-direction')).toBe('income')
      expect(rows[1]!.text()).toContain('Pago')
      expect(rows[0]!.attributes('data-state')).toBe('selected')
      expect(rows[1]!.attributes('data-state')).toBeUndefined()
      expect(rows[0]!.find('a').attributes('href')).toBe('/movements/m-1/detail')
    })

    it('marks the sort of the due date as the default one', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('thead th[aria-sort="ascending"]').text()).toContain('Vencimento')
    })

    it('says that a card payment was made on the card', async () => {
      const onCard = { ...movements[1]!, paymentMethod: 'CARD' as const }
      const { wrapper } = await render(undefined, [november, october], [onCard])

      expect(wrapper.find('tbody tr').text()).toContain('Pago no cartão')
    })

    it('marks an invoice payment with the invoice badge and leaves its cost center and classification empty', async () => {
      const invoicePayment: MovementListView = {
        ...movements[0]!,
        name: 'Pagamento de fatura, Visa',
        classification: null,
        costCenter: null,
        invoicePayment: true,
      }
      const { wrapper } = await render(
        undefined,
        [november, october],
        [invoicePayment, movements[1]!],
      )

      const rows = wrapper.findAll('tbody tr')
      expect(rows[0]!.findAll('td')[2]!.text()).toBe('Pagamento de fatura, Visa fatura')
      expect(rows[0]!.findAll('td')[5]!.text()).toBe('')
      expect(rows[0]!.findAll('td')[6]!.text()).toBe('')
      expect(rows[1]!.findAll('td')[2]!.find('[data-slot="badge"]').exists()).toBe(false)
    })

    it('uses the compact layout on the phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render()

      expect(wrapper.find('table').exists()).toBe(false)
      expect(wrapper.text()).toContain('Conta de água')
      expect(wrapper.text()).toContain('Moradia')
      expect(wrapper.text()).toContain('Vencimento: 20/11/2026')
    })

    it('shows the status right under the name in the card on the phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render()
      const text = wrapper.text()

      expect(text.indexOf('Conta de água')).toBeLessThan(text.indexOf('Vencido há 1 dia'))
      expect(text.indexOf('Vencido há 1 dia')).toBeLessThan(text.indexOf('Vencimento: 20/11/2026'))
    })

    it('names the movements in the pagination, in the singular and in the plural', async () => {
      const { wrapper } = await render()
      expect(wrapper.text()).toContain('movimentos')

      const { wrapper: single } = await render(undefined, [november, october], [movements[0]!])
      expect(single.text()).toContain('1–1 de 1 movimento')
    })

    it('describes all periods when none is chosen', async () => {
      const { wrapper } = await render('/movements?period=all')

      expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
        'Receitas e despesas de todos os períodos.',
      )
      expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
      expect(financialPeriodsApi.findResult).not.toHaveBeenCalled()
    })

    it('warns that an expired period still accepts postings', async () => {
      const { wrapper } = await render(undefined, [october])

      expect(wrapper.find('[data-slot="expired-notice"]').text()).toContain(
        'Outubro expirou em 31/10/2026 e continua aberto',
      )
    })

    it('goes to the closing of the expired period from the warning', async () => {
      const { wrapper, router } = await render(undefined, [october])
      const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)

      await wrapper.find('[data-slot="go-to-closing"]').trigger('click')

      expect(push).toHaveBeenCalledWith({ name: 'closing', query: { period: 'p-10' } })
    })

    it('does not warn about a period that has not expired', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="expired-notice"]').exists()).toBe(false)
    })

    it('keeps the list without a default period when there are no periods', async () => {
      const { wrapper, router } = await render(undefined, [])

      expect(router.currentRoute.value.query).toEqual({})
      expect(listing()[0]![0].financialPeriods).toBeUndefined()
      expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
        'Receitas e despesas de todos os períodos.',
      )
      expect(financialPeriodsApi.findResult).not.toHaveBeenCalled()
    })
  })

  describe('summary', () => {
    it('shows the received, to pay, paid and result of the period', async () => {
      const { wrapper } = await render()

      expect(financialPeriodsApi.findResult).toHaveBeenCalledWith('p-11')
      const summary = wrapper.find('[data-slot="summary"]')
      expect(summary.element.children).toHaveLength(4)
      expect(summary.text()).toContain('Recebido')
      expect(summary.text()).toContain('Receitas pagas')
      expect(summary.text()).toContain('Despesas pagas')
      expect(summary.text()).toContain('Receitas − despesas')
      const values = summary.findAll('[data-slot="currency"]')
      expect(values.map((value) => value.text())).toEqual([
        expect.stringMatching(/^R\$\s8\.400,00$/),
        expect.stringMatching(/^R\$\s1\.250,50$/),
        expect.stringMatching(/^R\$\s96,12$/),
        expect.stringMatching(/^R\$\s8\.303,88$/),
      ])
      expect(values.map((value) => value.attributes('data-direction'))).toEqual([
        'income',
        'expense',
        'expense',
        undefined,
      ])
    })

    it('signs and colors the result only when it is negative', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({
        ...periodResult,
        result: -50,
      })
      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      const result = wrapper.findAll('[data-slot="summary"] [data-slot="currency"]')[3]!
      expect(result.text()).toMatch(/^−R\$\s50,00$/)
      expect(result.attributes('data-direction')).toBe('expense')
    })

    it('keeps the plain note on the paid card when nothing was paid on card', async () => {
      const { wrapper } = await render()

      const note = wrapper.find('[data-slot="paid-note"]')
      expect(note.classes()).toContain('whitespace-normal')
      expect(note.text()).toBe('Despesas pagas')
      expect(note.find('[data-slot="currency"]').exists()).toBe(false)
    })

    it('says how much was paid on card in the note of the paid card, without sign', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({
        ...periodResult,
        paidOnCard: 240.87,
      })
      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      const note = wrapper.find('[data-slot="paid-note"]')
      expect(note.text()).toMatch(/^Despesas pagas · R\$\s240,87 delas no cartão$/)
      expect(note.text()).not.toMatch(/[−+]/)
      expect(note.find('[data-slot="currency"]').attributes('data-direction')).toBeUndefined()
    })

    it('shows what is left to pay and how many expenses are overdue', async () => {
      const { wrapper } = await render()

      const toPay = wrapper.find('[data-slot="to-pay"]')
      expect(toPay.text()).toContain('A pagar')
      expect(toPay.text()).toMatch(/A pagarR\$\s1\.250,50/)
      expect(toPay.text()).not.toContain('−')
      expect(toPay.text()).toContain('2 vencidos')
    })

    it('uses the singular for a single overdue expense', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({
        ...periodResult,
        overdueExpenses: 1,
      })
      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(wrapper.find('[data-slot="to-pay"]').text()).toContain('1 vencido')
      expect(wrapper.find('[data-slot="to-pay"]').text()).not.toContain('vencidos')
    })

    it('says nothing is overdue when there are no overdue expenses', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({
        ...periodResult,
        overdueExpenses: 0,
      })
      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(wrapper.find('[data-slot="to-pay"]').text()).toContain('Nada vencido')
    })

    it('loads the result again when the period changes and drops it for all periods', async () => {
      const { wrapper } = await render()

      periodSelect(wrapper).vm.$emit('update:modelValue', 'p-10')
      await flushPromises()
      expect(financialPeriodsApi.findResult).toHaveBeenLastCalledWith('p-10')
      expect(wrapper.find('[data-slot="summary"]').exists()).toBe(true)

      periodSelect(wrapper).vm.$emit('update:modelValue', 'all')
      await flushPromises()
      expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
    })

    it('shows the server error when the result cannot be loaded', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findResult).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(wrapper.find('[data-slot="summary"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })
  })

  describe('tabs and search', () => {
    it('offers the counts of the tabs and filters by the situation', async () => {
      const { wrapper } = await render()

      expect(
        wrapper.findAll('[data-slot="filter-card"] [aria-pressed]').map((button) => button.text()),
      ).toEqual(['Em aberto 1', 'Pagos 1', 'Todos 2'])
      expect(buttonWithText(wrapper, 'Todos').attributes('aria-pressed')).toBe('true')

      await buttonWithText(wrapper, 'Pagos').trigger('click')
      await flushPromises()

      expect(lastListing()).toMatchObject({ statuses: ['PAID'], page: 0 })
    })

    it('says in the placeholder that the search looks only at the name', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('input[type="search"]').attributes('placeholder')).toBe('Nome')
    })

    it('has the tabs, the search, Filtros avançados and Limpar in one bar, in this order', async () => {
      const { wrapper } = await render()

      const order = [
        buttonWithText(wrapper, 'Em aberto').element,
        wrapper.find('form[role="search"]').element,
        buttonWithText(wrapper, 'Filtros avançados').element,
        clearButton(wrapper).element,
      ]
      order.slice(1).forEach((element, index) => {
        expect(
          Boolean(
            order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ).toBe(true)
      })
      expect(wrapper.find('[data-slot="filters"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
      expect(clearButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('makes the counts of the tabs follow the search and the filters', async () => {
      const { wrapper } = await render()
      vi.mocked(movementsApi.counts).mockClear()

      await wrapper.find('input').setValue('agua')
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(countQueries()).toEqual([expect.objectContaining({ filter: 'agua' })])

      await openSheet(wrapper)
      await chooseType('Despesas')
      await applyInSheet()
      expect(countQueries()).toEqual([
        expect.objectContaining({ filter: 'agua' }),
        expect.objectContaining({ filter: 'agua', type: 'EXPENSE' }),
      ])
    })

    it('summarises the search with the number of movements found', async () => {
      const { wrapper } = await render()

      await wrapper.find('input').setValue('agua')
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()

      expect(wrapper.text()).toContain('2 movimentos encontrados para “agua”')
    })

    it('clears the search with the clear button of the field', async () => {
      const { wrapper } = await render()

      await wrapper.find('input').setValue('agua')
      await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
      await flushPromises()

      expect(lastListing().filter).toBeUndefined()
    })
  })

  describe('URL state', () => {
    it('opens with the state of the URL, which stays there', async () => {
      const location =
        '/movements?period=all&type=EXPENSE&costCenter=cc-1&classification=cl-1&overdue=true&status=OPEN&sort=value,asc&filter=agua'

      const { router } = await render(location)

      expect(listing()[0]![0]).toEqual({
        filter: 'agua',
        statuses: ['OPEN'],
        type: 'EXPENSE',
        costCenter: 'cc-1',
        classification: 'cl-1',
        overdue: true,
        financialPeriods: undefined,
        page: 0,
        size: 25,
        sort: 'value,asc',
      })
      expect(router.currentRoute.value.fullPath).toBe(location)
      expect(financialPeriodsApi.findResult).not.toHaveBeenCalled()
    })

    it('ignores an unknown type and a flag that is not true', async () => {
      await render('/movements?period=p-11&type=BOGUS&overdue=maybe')

      expect(listing()[0]![0]).toMatchObject({ type: undefined, overdue: undefined })
    })

    it('does not write the default sort to the URL', async () => {
      const { router } = await render()

      expect(router.currentRoute.value.query.sort).toBeUndefined()
    })

    it('writes the filters to the URL as they change', async () => {
      const { wrapper, router } = await render()

      await openSheet(wrapper)
      await chooseType('Despesas')
      await chooseInSheetCombobox('Centro de custo', 'Casa')
      await applyInSheet()

      expect(router.currentRoute.value.query).toMatchObject({
        period: 'p-11',
        type: 'EXPENSE',
        costCenter: 'cc-1',
      })
    })

    it('writes the due dates to the URL and sends them to the server', async () => {
      const { router } = await render('/movements?period=p-11&dueFrom=2026-11-01&dueTo=2026-11-30')

      expect(listing()[0]![0]).toMatchObject({ dueFrom: '2026-11-01', dueTo: '2026-11-30' })
      expect(router.currentRoute.value.query).toMatchObject({
        dueFrom: '2026-11-01',
        dueTo: '2026-11-30',
      })
    })
  })

  describe('filters', () => {
    it('offers the periods, marking the expired and the closed ones', async () => {
      const { wrapper } = await render(undefined, [november, october, september])

      const select = periodSelect(wrapper)
      expect(select.props('label')).toBe('Período')
      expect(select.props('options')).toEqual([
        { value: 'all', label: 'Todos' },
        { value: 'p-11', label: 'Novembro' },
        { value: 'p-10', label: 'Outubro · expirado' },
        { value: 'p-09', label: 'Setembro · encerrado' },
      ])
      expect(select.props('modelValue')).toBe('p-11')
    })

    it('puts the period in the header, before the action, and not in the bar', async () => {
      const { wrapper } = await render()

      const header = wrapper.get('[data-slot="page-context"]')
      expect(header.text()).toContain('Período')
      expect(header.text()).toContain('Novembro')
      expect(wrapper.get('[data-slot="filter-card"]').text()).not.toContain('Período')
    })

    it('shows nothing as the period until the periods are loaded', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findAll).mockReturnValue(new Promise(() => undefined))
      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(periodSelect(wrapper).props('modelValue')).toBe('')
    })

    it('filters by the period', async () => {
      const { wrapper } = await render()

      periodSelect(wrapper).vm.$emit('update:modelValue', 'p-10')
      await flushPromises()
      expect(lastListing()).toMatchObject({ financialPeriods: ['p-10'], page: 0 })

      periodSelect(wrapper).vm.$emit('update:modelValue', 'all')
      await flushPromises()
      expect(lastListing().financialPeriods).toBeUndefined()
    })
  })

  describe('advanced filters', () => {
    it('opens the drawer with Tipo, Centro de custo, Classificação, Vencimento and Só vencidos, in this order', async () => {
      const { wrapper } = await render()

      await openSheet(wrapper)

      const text = sheet()!.textContent!
      const positions = [
        'Tipo',
        'Centro de custo',
        'Classificação',
        'Vencimento',
        'Só vencidos',
      ].map((label) => text.indexOf(label))
      expect(positions.every((position) => position >= 0)).toBe(true)
      expect([...positions].sort((first, second) => first - second)).toEqual(positions)
      expect(
        [...sheet()!.querySelectorAll('[data-slot="segmented-filter"] button')].map((button) =>
          button.textContent?.trim(),
        ),
      ).toEqual(['Todos', 'Receitas', 'Despesas'])
      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 2 movimentos')
    })

    it('says movimento in the singular', async () => {
      const { wrapper } = await render(undefined, [november, october], [movements[0]!])

      await openSheet(wrapper)

      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 1 movimento')
    })

    it('offers the cost centers by their full name, with Todos first', async () => {
      const { wrapper } = await render()
      await openSheet(wrapper)

      sheet()!.querySelector<HTMLElement>('button[aria-label="Centro de custo"]')!.click()
      await flushPromises()

      expect(optionsOfSheetCombobox()).toEqual(['Todos', 'Casa'])
    })

    it('offers only the classifications of the chosen type, with Todas first', async () => {
      const { wrapper } = await render()
      await openSheet(wrapper)
      sheet()!.querySelector<HTMLElement>('button[aria-label="Classificação"]')!.click()
      await flushPromises()
      expect(optionsOfSheetCombobox()).toEqual(['Todas', 'Moradia', 'Salário'])
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()

      await chooseType('Receitas')
      sheet()!.querySelector<HTMLElement>('button[aria-label="Classificação"]')!.click()
      await flushPromises()

      expect(optionsOfSheetCombobox()).toEqual(['Todas', 'Salário'])
    })

    it('applies only with the main button: the table, the URL, the tags and the badge', async () => {
      const { wrapper, router } = await render()
      await openSheet(wrapper)
      await chooseType('Despesas')
      await chooseInSheetCombobox('Centro de custo', 'Casa')
      await chooseInSheetCombobox('Classificação', 'Moradia')
      sheet()!.querySelector<HTMLElement>('[role="switch"]')!.click()
      await flushPromises()
      const loads = listing().length
      expect(wrapper.findAll('[data-slot="filter-chip"]')).toHaveLength(0)

      await applyInSheet()

      expect(listing()).toHaveLength(loads + 1)
      expect(lastListing()).toMatchObject({
        type: 'EXPENSE',
        costCenter: 'cc-1',
        classification: 'cl-1',
        overdue: true,
        page: 0,
      })
      expect(router.currentRoute.value.query).toEqual({
        period: 'p-11',
        type: 'EXPENSE',
        costCenter: 'cc-1',
        classification: 'cl-1',
        overdue: 'true',
      })
      expect(chipTexts(wrapper)).toEqual([
        'Tipo: Despesas',
        'Centro de custo: Casa',
        'Classificação: Moradia',
        'Só vencidos',
      ])
      expect(sheet()).toBeNull()
      expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('4')
    })

    it('applies a due date range as one tag, with the two ends or only one', async () => {
      vi.useRealTimers()
      const { wrapper } = await render()
      await openSheet(wrapper)
      for (const [label, text] of [
        ['De', '01/11/2026'],
        ['Até', '30/11/2026'],
      ] as const) {
        sheetField(label).value = text
        sheetField(label).dispatchEvent(new Event('input'))
        await flushPromises()
        sheetField(label).dispatchEvent(new Event('blur'))
        await flushPromises()
      }
      await wait(300)
      await applyInSheet()

      expect(lastListing()).toMatchObject({ dueFrom: '2026-11-01', dueTo: '2026-11-30' })
      expect(chipTexts(wrapper)).toEqual(['Vencimento: 01/11 a 30/11/2026'])
      expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('1')
    })

    it('turns Só vencidos on and off in the drawer', async () => {
      const { wrapper } = await render('/movements?period=p-11&overdue=true')
      await openSheet(wrapper)
      const toggle = sheet()!.querySelector<HTMLElement>('[role="switch"]')!
      expect(toggle.getAttribute('aria-checked')).toBe('true')

      toggle.click()
      await flushPromises()
      expect(toggle.getAttribute('aria-checked')).toBe('false')
      await applyInSheet()

      expect(lastListing().overdue).toBeUndefined()
      expect(chipTexts(wrapper)).toEqual([])
    })

    it('writes one end of the due range alone, from the URL', async () => {
      const { wrapper } = await render('/movements?period=p-11&dueTo=2026-11-30')

      expect(chipTexts(wrapper)).toEqual(['Vencimento: até 30/11/2026'])
    })

    it('recounts with the tab, the search and the period plus the draft, without changing the table', async () => {
      const { wrapper } = await render('/movements?period=p-10&status=OPEN&filter=agua')
      await openSheet(wrapper)
      const loads = listing().length

      await chooseType('Despesas')
      await wait(300)
      await flushPromises()

      expect(previewCalls().slice(-1)[0]![0]).toMatchObject({
        filter: 'agua',
        statuses: ['OPEN'],
        financialPeriods: ['p-10'],
        type: 'EXPENSE',
        page: 0,
        size: 1,
      })
      expect(listing()).toHaveLength(loads)
    })

    it('drops a classification that does not belong to the chosen type', async () => {
      const { wrapper } = await render('/movements?period=p-11&type=EXPENSE&classification=cl-1')
      await openSheet(wrapper)

      await chooseType('Receitas')
      await applyInSheet()
      expect(lastListing()).toMatchObject({ type: 'INCOME', classification: undefined })

      await openSheet(wrapper)
      await chooseType('Todos')
      await applyInSheet()
      expect(lastListing().type).toBeUndefined()
    })

    it('keeps a classification of the chosen type', async () => {
      const { wrapper } = await render('/movements?period=p-11&type=INCOME&classification=cl-2')
      await openSheet(wrapper)

      await chooseType('Receitas')
      await applyInSheet()

      expect(lastListing()).toMatchObject({ type: 'INCOME', classification: 'cl-2' })
    })

    it('discards the draft when the drawer is closed without the main button', async () => {
      const { wrapper } = await render()
      await openSheet(wrapper)
      await chooseType('Despesas')
      const loads = listing().length

      sheet()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()

      expect(sheet()).toBeNull()
      expect(listing()).toHaveLength(loads)
      expect(chipTexts(wrapper)).toEqual([])
    })

    it('shows the tag without a value while the options are not known yet', async () => {
      serve()
      vi.mocked(financialCostCentersApi.findAll).mockReturnValue(new Promise(() => undefined))
      const { wrapper } = await mountView(
        MovementListViewUnderTest,
        'movements',
        {},
        {},
        '/movements?period=p-11&costCenter=cc-1',
      )

      expect(chipTexts(wrapper)).toEqual(['Centro de custo:'])
    })

    it('opens the drawer from the text of a tag, with what is applied', async () => {
      const { wrapper } = await render('/movements?period=p-11&type=EXPENSE')

      await wrapper.get('[data-slot="filter-chip"] button').trigger('click')
      await flushPromises()

      expect(sheetButton('Despesas').getAttribute('aria-pressed')).toBe('true')
    })

    it('removes only its own filter with the X of a tag, at once', async () => {
      const { wrapper, router } = await render(
        '/movements?period=p-11&type=EXPENSE&costCenter=cc-1&classification=cl-1&dueFrom=2026-11-01&overdue=true',
      )

      for (const [name, query] of [
        [
          'Tipo',
          { costCenter: 'cc-1', classification: 'cl-1', dueFrom: '2026-11-01', overdue: 'true' },
        ],
        ['Centro de custo', { classification: 'cl-1', dueFrom: '2026-11-01', overdue: 'true' }],
        ['Classificação', { dueFrom: '2026-11-01', overdue: 'true' }],
        ['Vencimento', { overdue: 'true' }],
        ['Só vencidos', {}],
      ] as const) {
        await wrapper.get(`button[aria-label="Remover o filtro ${name}"]`).trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query).toEqual({ period: 'p-11', ...query })
      }
      expect(lastListing()).toMatchObject({
        type: undefined,
        costCenter: undefined,
        classification: undefined,
        dueFrom: undefined,
        overdue: undefined,
      })
      expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    })

    it('counts only the filters of the drawer in the badge, not the period', async () => {
      const { wrapper } = await render()

      expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
      periodSelect(wrapper).vm.$emit('update:modelValue', 'p-10')
      await flushPromises()
      expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
    })

    it('puts the period under the title, the square button and the tags with Limpar last, on a phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render('/movements?period=p-11&type=EXPENSE')

      expect(wrapper.get('[data-slot="page-context"]').classes()).toContain('max-md:basis-full')
      expect(
        wrapper.get('button[aria-label="Filtros avançados (1 aplicado)"]').classes(),
      ).toContain('size-10')
      const row = wrapper.get('[data-slot="filter-chips-row"]')
      expect(row.text()).toContain('Tipo')
      expect(row.text()).toContain('Limpar')
    })
  })

  describe('Limpar', () => {
    it('is off by default and on with a tab, the search or a filter of the drawer', async () => {
      const { wrapper } = await render()
      expect(clearButton(wrapper).attributes('disabled')).toBeDefined()

      await buttonWithText(wrapper, 'Pagos').trigger('click')
      await flushPromises()
      expect(clearButton(wrapper).attributes('disabled')).toBeUndefined()

      const { wrapper: drawer } = await render('/movements?period=p-11&overdue=true')
      expect(clearButton(drawer).attributes('disabled')).toBeUndefined()
    })

    it('puts the search, the tab and the drawer back to the default, and keeps the period', async () => {
      const { wrapper, router } = await render(
        '/movements?period=p-10&type=EXPENSE&dueFrom=2026-11-01&status=OPEN&filter=agua',
      )

      await clearButton(wrapper).trigger('click')
      await flushPromises()

      expect(lastListing()).toMatchObject({
        filter: undefined,
        statuses: undefined,
        type: undefined,
        dueFrom: undefined,
        financialPeriods: ['p-10'],
        page: 0,
      })
      expect(router.currentRoute.value.query).toEqual({ period: 'p-10' })
      expect(buttonWithText(wrapper, 'Todos').attributes('aria-pressed')).toBe('true')
      expect(clearButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('keeps all periods when that is the chosen one', async () => {
      const { wrapper } = await render('/movements?period=all&type=INCOME', [])

      await clearButton(wrapper).trigger('click')
      await flushPromises()

      expect(lastListing().type).toBeUndefined()
      expect(lastListing().financialPeriods).toBeUndefined()
    })
  })

  describe('sorting', () => {
    it('sorts by the value, the cost center and the due date', async () => {
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Valor (R$)').trigger('click')
      await flushPromises()
      expect(lastListing()).toMatchObject({ sort: 'value,asc' })

      await buttonWithText(wrapper, 'Centro de custo').trigger('click')
      await flushPromises()
      expect(lastListing()).toMatchObject({ sort: 'costCenter,asc' })

      await buttonWithText(wrapper, 'Vencimento').trigger('click')
      await flushPromises()
      expect(lastListing()).toMatchObject({ sort: 'dueDate,asc' })
    })

    it('reverses the default sort of the due date on the next click', async () => {
      const { wrapper } = await render()

      await buttonWithText(wrapper, 'Vencimento').trigger('click')
      await flushPromises()

      expect(lastListing()).toMatchObject({ sort: 'dueDate,desc' })
    })

    it('does not sort by the classification', async () => {
      const { wrapper } = await render()

      expect(
        wrapper
          .findAll('thead th')
          .find((header) => header.text() === 'Classificação')!
          .findAll('button'),
      ).toHaveLength(0)
    })
  })

  describe('row actions', () => {
    it('opens the details from the row menu', async () => {
      const { wrapper, router } = await render()

      await chooseRowAction(wrapper, 0, 'Detalhes')

      expect(router.currentRoute.value.name).toBe('movements.detail')
      expect(router.currentRoute.value.params.id).toBe('m-1')
    })

    it('opens the details when a row is clicked', async () => {
      const { wrapper, router } = await render()

      await wrapper.findAll('tbody tr')[1]!.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('movements.detail')
      expect(router.currentRoute.value.params.id).toBe('m-2')
    })

    it('offers an open expense to pay, edit and delete', async () => {
      const { wrapper } = await render()

      expect(await menuItems(wrapper, 0)).toEqual(['Detalhes', 'Pagar', 'Editar', 'Excluir'])
    })

    it('offers an open income to receive', async () => {
      const income = { ...movements[0]!, type: 'INCOME' as const, overdue: false }
      const { wrapper } = await render(undefined, [november, october], [income])

      expect(await menuItems(wrapper, 0)).toContain('Receber')
    })

    it('offers the income of a reimbursement to receive and delete, but not to edit', async () => {
      const reimbursement = {
        ...movements[0]!,
        type: 'INCOME' as const,
        overdue: false,
        importReimbursement: { id: 'i-1', fileName: 'fatura.ofx' },
      }
      const { wrapper } = await render(undefined, [november, october], [reimbursement])

      expect(await menuItems(wrapper, 0)).toEqual(['Detalhes', 'Receber', 'Excluir'])
    })

    it('offers a paid movement of an open period to undo the payment', async () => {
      const { wrapper } = await render()

      expect(await menuItems(wrapper, 1)).toEqual(['Detalhes', 'Desfazer pagamento'])
    })

    it('offers no undo for a paid movement of a closed period', async () => {
      const closed = {
        ...movements[1]!,
        financialPeriod: { ...period, status: 'CLOSED' as const },
      }
      const { wrapper } = await render(undefined, [november, october], [closed])

      expect(await menuItems(wrapper, 0)).toEqual(['Detalhes'])
    })

    it('goes to the form to create and to edit', async () => {
      const { wrapper, router } = await render()

      await buttonWithText(wrapper, 'Criar').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('movements.create')

      await router.push('/movements?period=p-11')
      await flushPromises()
      await chooseRowAction(wrapper, 0, 'Editar')
      expect(router.currentRoute.value.name).toBe('movements.update')
      expect(router.currentRoute.value.params.id).toBe('m-1')
    })

    it('deletes an open movement after confirmation, naming it', async () => {
      vi.mocked(movementsApi.remove).mockResolvedValue(undefined)
      const { wrapper } = await render()
      serve([november, october], movements.slice(1))
      const dialog = useConfirmDialog()

      await chooseRowAction(wrapper, 0, 'Excluir')
      expect(dialog.state.options.title).toBe('Excluir “Conta de água”?')
      dialog.accept()
      await flushPromises()

      expect(movementsApi.remove).toHaveBeenCalledWith('m-1')
      expect(wrapper.findAll('tbody tr')).toHaveLength(1)
      expect(toast.success).toHaveBeenCalledWith('Movimento excluído', {
        description: '“Conta de água” saiu da lista.',
        duration: 4000,
      })
    })

    it('keeps the movement when the deletion is not confirmed', async () => {
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 0, 'Excluir')
      useConfirmDialog().cancel()
      await flushPromises()

      expect(movementsApi.remove).not.toHaveBeenCalled()
    })
  })

  describe('payment', () => {
    it('pays an open movement from the dialog and reloads the list and the totals', async () => {
      vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 0, 'Pagar')
      const dialog = wrapper.getComponent(PayMovementDialog)
      expect(dialog.props('movement')).toMatchObject({ id: 'm-1', type: 'EXPENSE' })

      const before = listing().length
      dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1', paidOn: '2026-11-21' })
      await flushPromises()

      expect(movementsApi.pay).toHaveBeenCalledWith('m-1', {
        wallet: 'w-1',
        paidOn: '2026-11-21',
      })
      expect(toast.success).toHaveBeenCalledWith('Pagamento registrado', expect.anything())
      expect(dialog.props('movement')).toBeNull()
      expect(listing().length).toBe(before + 1)
      expect(financialPeriodsApi.findResult).toHaveBeenCalledTimes(2)
    })

    it('gives the dialog the active wallets and cards', async () => {
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 0, 'Pagar')
      const dialog = wrapper.getComponent(PayMovementDialog)

      expect(dialog.props('wallets')).toEqual([{ id: 'w-1', name: 'Conta' }])
      expect(dialog.props('cards')).toEqual([{ id: 'c-1', name: 'Visa' }])
    })

    it('closes the payment dialog without paying', async () => {
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 0, 'Pagar')
      wrapper.getComponent(PayMovementDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(PayMovementDialog).props('movement')).toBeNull()
      expect(movementsApi.pay).not.toHaveBeenCalled()
    })

    it('keeps the dialog open and shows the error when the payment fails', async () => {
      vi.mocked(movementsApi.pay).mockRejectedValue(problem(400, { error: 'invalid-discount' }))
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 0, 'Pagar')
      const dialog = wrapper.getComponent(PayMovementDialog)
      dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1' })
      await flushPromises()

      expect(dialog.props('movement')).not.toBeNull()
      expect(dialog.props('messages')).toHaveLength(1)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    })

    it('clears the payment error when the dialog is opened again', async () => {
      vi.mocked(movementsApi.pay).mockRejectedValue(problem(400, { error: 'invalid-discount' }))
      const { wrapper } = await render()
      await chooseRowAction(wrapper, 0, 'Pagar')
      const dialog = wrapper.getComponent(PayMovementDialog)
      dialog.vm.$emit('pay', dialog.props('movement'), { wallet: 'w-1' })
      await flushPromises()
      dialog.vm.$emit('close')
      await flushPromises()

      await chooseRowAction(wrapper, 0, 'Pagar')

      expect(wrapper.getComponent(PayMovementDialog).props('messages')).toEqual([])
    })

    it('shows the server error when the wallets cannot be loaded', async () => {
      serve()
      vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })
  })

  describe('selection and batch payment', () => {
    const power: MovementListView = {
      ...movements[0]!,
      id: 'm-3',
      name: 'Conta de luz',
      value: 50,
      overdue: false,
    }
    const bonus: MovementListView = {
      ...movements[1]!,
      id: 'm-4',
      name: 'Bônus',
      value: 1000,
      status: 'OPEN',
    }
    const invoicePayment: MovementListView = {
      ...movements[0]!,
      id: 'm-5',
      name: 'Pagamento de fatura, Visa',
      invoicePayment: true,
    }
    const content = [movements[0]!, power, movements[1]!]

    function boxes(wrapper: Wrapper) {
      return wrapper.findAll('tbody [data-slot="checkbox"]')
    }

    function bar(wrapper: Wrapper) {
      return wrapper.find('[data-slot="selection-bar"]')
    }

    async function pick(wrapper: Wrapper, ...rows: number[]) {
      for (const row of rows) {
        await boxes(wrapper)[row]!.trigger('click')
      }
    }

    async function openBatch(wrapper: Wrapper) {
      await buttonWithText(wrapper, 'Pagar selecionados').trigger('click')
      await flushPromises()
      return wrapper.getComponent(BatchPaymentDialog)
    }

    it('has no bar until something is picked', async () => {
      const { wrapper } = await render(undefined, [november, october], content)

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('picks rows, tints them and counts them with the total in the bar', async () => {
      const { wrapper } = await render(undefined, [november, october], content)

      await pick(wrapper, 0, 1)

      expect(bar(wrapper).text()).toContain('2 selecionados')
      expect(bar(wrapper).text()).toContain('146,12')
      const rows = wrapper.findAll('tbody tr')
      expect(rows[0]!.attributes('data-picked')).toBe('true')
      expect(rows[1]!.attributes('data-picked')).toBe('true')
      expect(rows[2]!.attributes('data-picked')).toBeUndefined()
      expect(rows[0]!.attributes('data-state')).toBe('selected')
    })

    it('unpicks a row and hides the bar when nothing is left', async () => {
      const { wrapper } = await render(undefined, [november, october], content)

      await pick(wrapper, 0)
      expect(bar(wrapper).exists()).toBe(true)
      await pick(wrapper, 0)

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('does not let a paid row or an invoice payment be picked, and says why', async () => {
      const { wrapper } = await render(
        undefined,
        [november, october],
        [movements[1]!, invoicePayment],
      )

      expect(boxes(wrapper)[0]!.attributes('disabled')).toBeDefined()
      expect(boxes(wrapper)[1]!.attributes('disabled')).toBeDefined()
      expect(
        wrapper.findAll('tbody [data-slot="pick-box"]').map((box) => box.attributes('title')),
      ).toEqual(['Já pago', 'Pagamento de fatura se paga pela fatura'])
      expect(wrapper.find('thead [data-slot="checkbox"]').attributes('disabled')).toBeDefined()
    })

    it('picks every eligible row from the header and clears them from it', async () => {
      const { wrapper } = await render(undefined, [november, october], content)
      const header = wrapper.find('thead [data-slot="checkbox"]')

      await header.trigger('click')
      expect(bar(wrapper).text()).toContain('2 selecionados')
      expect(header.attributes('data-state')).toBe('checked')

      await header.trigger('click')
      expect(bar(wrapper).exists()).toBe(false)
    })

    it('shows the header as partly checked when only some rows are picked', async () => {
      const { wrapper } = await render(undefined, [november, october], content)

      await pick(wrapper, 0)

      expect(wrapper.find('thead [data-slot="checkbox"]').attributes('data-state')).toBe(
        'indeterminate',
      )
    })

    it('keeps the link on the name and out of the select column', async () => {
      const { wrapper } = await render(undefined, [november, october], content)
      const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')

      expect(cells[0]!.find('a').exists()).toBe(false)
      expect(cells[1]!.find('a').exists()).toBe(false)
      expect(cells[2]!.find('a').exists()).toBe(true)
    })

    it('keeps the box of a card outside the link and away from the detail on the phone', async () => {
      useCompactViewport(true)
      const { wrapper, router } = await render(undefined, [november, october], content)
      const path = router.currentRoute.value.path
      const box = wrapper.find('[data-slot="pick-box"] [role="checkbox"]')

      expect(box.element.closest('a')).toBeNull()
      await box.trigger('click')

      expect(router.currentRoute.value.path).toBe(path)
    })

    it('does not open the detail when the box is clicked', async () => {
      const { wrapper, router } = await render(undefined, [november, october], content)
      const path = router.currentRoute.value.path

      await pick(wrapper, 0)

      expect(router.currentRoute.value.path).toBe(path)
    })

    it('clears the selection from the bar', async () => {
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0)

      await buttonWithText(wrapper, 'Limpar seleção').trigger('click')

      expect(bar(wrapper).exists()).toBe(false)
    })

    it('blocks the button of a selection with expenses and incomes', async () => {
      const { wrapper } = await render(undefined, [november, october], [movements[0]!, bonus])

      await pick(wrapper, 0, 1)

      expect(bar(wrapper).text()).toContain('1 despesa · 1 receita')
      expect(
        bar(wrapper).find('[data-slot="pay-wrapper"] button').attributes('disabled'),
      ).toBeDefined()
    })

    it('offers to receive when the selection is only incomes', async () => {
      const { wrapper } = await render(undefined, [november, october], [bonus])

      await pick(wrapper, 0)

      expect(bar(wrapper).text()).toContain('Receber')
    })

    it('keeps the selection when the page changes and clears it when a filter changes', async () => {
      const { wrapper, router } = await render(undefined, [november, october], content)
      await pick(wrapper, 0)

      await router.replace({ query: { ...router.currentRoute.value.query, page: '2' } })
      await flushPromises()
      expect(bar(wrapper).exists()).toBe(true)

      await router.replace({ query: { ...router.currentRoute.value.query, type: 'EXPENSE' } })
      await flushPromises()
      expect(bar(wrapper).exists()).toBe(false)
    })

    it('opens the batch dialog with the selected movements and the active wallets and cards', async () => {
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0, 1)

      const dialog = await openBatch(wrapper)

      expect(dialog.props('open')).toBe(true)
      expect(dialog.props('movements').map(({ id }) => id)).toEqual(['m-1', 'm-3'])
      expect(dialog.props('wallets')).toEqual([{ id: 'w-1', name: 'Conta' }])
      expect(dialog.props('cards')).toEqual([{ id: 'c-1', name: 'Visa' }])
    })

    it('pays the batch, clears the selection, announces it and reloads the list and the totals', async () => {
      vi.mocked(movementsApi.payAll).mockResolvedValue([])
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0, 1)
      const dialog = await openBatch(wrapper)
      const before = listing().length
      const form = {
        wallet: 'w-1',
        paidOn: '2026-11-21',
        movements: [
          { id: 'm-1', discount: 0 },
          { id: 'm-3', discount: 0 },
        ],
      }

      dialog.vm.$emit('pay', form, { receiving: false, total: 146.12, walletName: 'Conta' })
      await flushPromises()

      expect(movementsApi.payAll).toHaveBeenCalledWith(form)
      expect(toast.success).toHaveBeenCalledWith('2 pagamentos registrados', expect.anything())
      expect(dialog.props('open')).toBe(false)
      expect(bar(wrapper).exists()).toBe(false)
      expect(listing().length).toBe(before + 1)
      expect(financialPeriodsApi.findResult).toHaveBeenCalledTimes(2)
    })

    it('keeps everything and marks the lines when the server refuses the batch', async () => {
      vi.mocked(movementsApi.payAll).mockRejectedValue(
        problem(422, {
          error: 'batch-payment-refused',
          parameters: { lines: [{ id: 'm-1', error: 'movement-already-paid' }] },
        }),
      )
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0, 1)
      const dialog = await openBatch(wrapper)

      dialog.vm.$emit('pay', { wallet: 'w-1', movements: [] }, { receiving: false, total: 1 })
      await flushPromises()

      expect(dialog.props('open')).toBe(true)
      expect(dialog.props('refusals')).toEqual({ 'm-1': 'movement-already-paid' })
      expect(dialog.props('messages')).toEqual([])
      expect(bar(wrapper).exists()).toBe(true)
      expect(toast.success).not.toHaveBeenCalled()
    })

    it('takes a line out of the batch and out of the selection', async () => {
      vi.mocked(movementsApi.payAll).mockRejectedValue(
        problem(422, {
          error: 'batch-payment-refused',
          parameters: { lines: [{ id: 'm-1', error: 'movement-already-paid' }] },
        }),
      )
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0, 1)
      const dialog = await openBatch(wrapper)
      dialog.vm.$emit('pay', { wallet: 'w-1', movements: [] }, { receiving: false, total: 1 })
      await flushPromises()

      dialog.vm.$emit('remove', 'm-1')
      await flushPromises()

      expect(bar(wrapper).text()).toContain('1 selecionado')
      expect(dialog.props('refusals')).toEqual({})
    })

    it('closes the batch dialog and keeps the selection', async () => {
      const { wrapper } = await render(undefined, [november, october], content)
      await pick(wrapper, 0)
      const dialog = await openBatch(wrapper)

      dialog.vm.$emit('close')
      await flushPromises()

      expect(dialog.props('open')).toBe(false)
      expect(bar(wrapper).exists()).toBe(true)
    })

    it('picks a single movement from the box of its card on the phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render(undefined, [november, october], content)

      await wrapper.find('[data-slot="pick-box"] [data-slot="checkbox"]').trigger('click')

      expect(bar(wrapper).text()).toContain('1 selecionado')
    })

    it('puts the box before the name and a select-all row above the cards on the phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render(undefined, [november, october], content)

      expect(wrapper.find('[data-slot="select-all"]').text()).toContain('Selecionar todas')
      await wrapper.find('[data-slot="select-all"] [data-slot="checkbox"]').trigger('click')

      expect(bar(wrapper).text()).toContain('2 selecionados')
      const cards = wrapper.findAll(
        '[data-slot="items-cards"] > [data-slot="card"], [data-layout="compact"] > div',
      )
      expect(cards.some((card) => card.find('[data-slot="pick-box"]').exists())).toBe(true)
    })
  })

  describe('undoing a payment', () => {
    it('opens the undo dialog with the movement and undoes the payment when confirmed', async () => {
      vi.mocked(movementsApi.findById).mockResolvedValue(paidMovement)
      vi.mocked(movementsApi.undoPayment).mockResolvedValue({} as never)
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 1, 'Desfazer pagamento')
      const dialog = wrapper.getComponent(UndoPaymentDialog)
      expect(movementsApi.findById).toHaveBeenCalledWith('m-2')
      expect(dialog.props('movement')).toMatchObject({ id: 'm-2' })
      expect(document.body.textContent).toContain('Desfazer o pagamento de “Salário de novembro”?')

      const before = listing().length
      dialog.vm.$emit('confirm', paidMovement)
      await flushPromises()

      expect(movementsApi.undoPayment).toHaveBeenCalledWith('m-2')
      expect(toast.success).toHaveBeenCalledWith('Pagamento desfeito', expect.anything())
      expect(dialog.props('movement')).toBeNull()
      expect(listing().length).toBe(before + 1)
      expect(financialPeriodsApi.findResult).toHaveBeenCalledTimes(2)
    })

    it('keeps the payment when the undo dialog is closed', async () => {
      vi.mocked(movementsApi.findById).mockResolvedValue(paidMovement)
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 1, 'Desfazer pagamento')
      wrapper.getComponent(UndoPaymentDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(UndoPaymentDialog).props('movement')).toBeNull()
      expect(movementsApi.undoPayment).not.toHaveBeenCalled()
    })

    it('keeps the dialog open and shows the error when the undo fails', async () => {
      vi.mocked(movementsApi.findById).mockResolvedValue(paidMovement)
      vi.mocked(movementsApi.undoPayment).mockRejectedValue(problem(500))
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 1, 'Desfazer pagamento')
      const dialog = wrapper.getComponent(UndoPaymentDialog)
      dialog.vm.$emit('confirm', paidMovement)
      await flushPromises()

      expect(dialog.props('movement')).not.toBeNull()
      expect(dialog.props('messages')).toHaveLength(1)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    })

    it('shows the server error when the movement of the undo cannot be loaded', async () => {
      vi.mocked(movementsApi.findById).mockRejectedValue(problem(500))
      const { wrapper } = await render()

      await chooseRowAction(wrapper, 1, 'Desfazer pagamento')

      expect(wrapper.getComponent(UndoPaymentDialog).props('movement')).toBeNull()
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })
  })

  describe('list states', () => {
    it('shows the empty state of the period and offers to create the first movement', async () => {
      serve([november], [])
      vi.mocked(movementsApi.findAll).mockImplementation(() => Promise.resolve(pageOf([], 0)))
      vi.mocked(movementsApi.counts).mockResolvedValue({ open: 0, paid: 0, total: 0 })

      const { wrapper, router } = await mountView(MovementListViewUnderTest, 'movements')

      const empty = wrapper.find('[data-state="empty"]')
      expect(empty.text()).toContain('Nenhum movimento em Novembro')
      expect(empty.text()).toContain('Lance a primeira receita ou despesa do período.')
      await empty.find('button').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('movements.create')
    })

    it('shows the empty state of all periods', async () => {
      serve([november], [])
      vi.mocked(movementsApi.findAll).mockImplementation(() => Promise.resolve(pageOf([], 0)))
      vi.mocked(movementsApi.counts).mockResolvedValue({ open: 0, paid: 0, total: 0 })

      const { wrapper } = await mountView(
        MovementListViewUnderTest,
        'movements',
        {},
        {},
        '/movements?period=all',
      )

      expect(wrapper.find('[data-state="empty"]').text()).toContain('Nenhum movimento ainda')
    })

    it('says nothing matched the search and clears the search, the tab and the filters', async () => {
      const { wrapper } = await render('/movements?period=p-10&type=EXPENSE&status=OPEN')
      vi.mocked(movementsApi.findAll).mockImplementation((query: MovementQuery) =>
        Promise.resolve(pageOf([], query.size === 1 ? 2 : 0)),
      )

      await wrapper.find('input[type="search"]').setValue('zzz')
      await wrapper.find('input[type="search"]').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      const noResult = wrapper.find('[data-state="no-result"]')
      expect(noResult.text()).toContain('Nenhum movimento encontrado para “zzz”')
      expect(noResult.text()).toContain('Mude os filtros ou limpe a busca.')

      await noResult.find('button').trigger('click')
      await flushPromises()
      expect(lastListing()).toMatchObject({
        filter: undefined,
        statuses: undefined,
        type: undefined,
        financialPeriods: ['p-10'],
      })
    })

    it('says nothing matched the filters when there is no search text', async () => {
      const { wrapper } = await render()
      vi.mocked(movementsApi.findAll).mockImplementation((query: MovementQuery) =>
        Promise.resolve(pageOf([], query.size === 1 ? 2 : 0)),
      )

      await openSheet(wrapper)
      await chooseType('Receitas')
      await applyInSheet()

      const noResult = wrapper.find('[data-state="no-result"]')
      expect(noResult.text()).toContain('Nenhum movimento com esses filtros')
      expect(noResult.text()).toContain('Limpar filtros')
    })

    it('shows the error state when the movements cannot be loaded and retries', async () => {
      serve()
      vi.mocked(movementsApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')
      const error = wrapper.find('[data-state="error"]')
      expect(error.exists()).toBe(true)
      expect(error.text()).toContain('O servidor não respondeu. Seus filtros continuam na URL.')

      serve()
      await wrapper.find('[data-state="error"] button').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    })

    it('shows the server error when the options cannot be loaded', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })
  })

  describe('estimated movement', () => {
    const estimate: MovementListView = { ...movements[0]!, estimated: true }

    function renderEstimate() {
      return render(undefined, [november, october], [estimate, movements[1]!])
    }

    async function choose(label: string) {
      const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (candidate) => candidate.textContent?.trim() === label,
      )!
      item.click()
      await flushPromises()
    }

    it('badges only the estimated row', async () => {
      const { wrapper } = await renderEstimate()

      const rows = wrapper.findAll('tbody tr')
      expect(rows.map((row) => row.find('[data-slot="estimated"]').exists())).toEqual([true, false])
    })

    it('offers to inform the value between paying and editing', async () => {
      const { wrapper } = await renderEstimate()

      expect(await menuItems(wrapper, 0)).toEqual([
        'Detalhes',
        'Pagar',
        'Informar valor',
        'Editar',
        'Excluir',
      ])
    })

    it('informs the value from the row and reloads the list', async () => {
      const { wrapper } = await renderEstimate()
      vi.mocked(movementsApi.informValue).mockResolvedValue({} as never)
      const before = listing().length

      await menuItems(wrapper, 0)
      await choose('Informar valor')
      const dialog = wrapper.getComponent(InformValueDialog)
      dialog.vm.$emit('confirm', dialog.props('movement'), 120)
      await flushPromises()

      expect(movementsApi.informValue).toHaveBeenCalledWith(estimate.id, 120)
      expect(listing().length).toBeGreaterThan(before)
      expect(dialog.props('movement')).toBeNull()
    })

    function renderTwoEstimates() {
      return render(
        undefined,
        [november, october],
        [estimate, { ...estimate, id: 'm-3', name: 'Conta de luz' }],
      )
    }

    function deferredSaving() {
      let resolve!: (movement: MovementView) => void
      let reject!: (error: Error) => void
      const promise = new Promise<MovementView>((succeed, fail) => {
        resolve = succeed
        reject = fail
      })
      return { promise, resolve, reject }
    }

    async function confirmThenOpenAnother(wrapper: Wrapper) {
      await menuItems(wrapper, 0)
      await choose('Informar valor')
      const dialog = wrapper.getComponent(InformValueDialog)
      dialog.vm.$emit('confirm', dialog.props('movement'), 120)
      dialog.vm.$emit('close')
      await flushPromises()
      await menuItems(wrapper, 1)
      await choose('Informar valor')
      return dialog
    }

    it('leaves the dialog of another movement open when an earlier value is saved', async () => {
      const saving = deferredSaving()
      vi.mocked(movementsApi.informValue).mockReturnValue(saving.promise)
      const { wrapper } = await renderTwoEstimates()
      const dialog = await confirmThenOpenAnother(wrapper)
      const before = listing().length

      saving.resolve({ ...paidMovement, id: estimate.id })
      await flushPromises()

      expect(dialog.props('movement')).toMatchObject({ name: 'Conta de luz' })
      expect(toast.success).toHaveBeenCalledWith('Valor informado', expect.anything())
      expect(listing().length).toBe(before + 1)
    })

    it('keeps the refusal of an earlier value out of the dialog of another movement', async () => {
      const saving = deferredSaving()
      vi.mocked(movementsApi.informValue).mockReturnValue(saving.promise)
      const { wrapper } = await renderTwoEstimates()
      const dialog = await confirmThenOpenAnother(wrapper)
      const refusal = problem(400, { error: 'movement-not-estimated' })

      saving.reject(refusal)
      await flushPromises()

      expect(dialog.props('messages')).toEqual([])
      expect(dialog.props('movement')).toMatchObject({ name: 'Conta de luz' })
      expect(wrapper.find('[data-slot="server-error"]').text()).toContain(`${estimate.name}: `)
    })

    it('pays the informed value of a picked movement that left the page', async () => {
      const { wrapper } = await renderEstimate()
      vi.mocked(movementsApi.informValue).mockResolvedValue({
        ...paidMovement,
        id: estimate.id,
        value: 5000,
        estimated: false,
      })
      vi.mocked(movementsApi.payAll).mockResolvedValue([])
      await wrapper.findAll('tbody [data-slot="checkbox"]')[0]!.trigger('click')
      serve([november, october], [movements[1]!])

      await menuItems(wrapper, 0)
      await choose('Informar valor')
      const informing = wrapper.getComponent(InformValueDialog)
      informing.vm.$emit('confirm', informing.props('movement'), 5000)
      await flushPromises()

      expect(wrapper.find('[data-slot="selection-bar"]').text()).toContain('5.000,00')
      await buttonWithText(wrapper, 'Pagar selecionados').trigger('click')
      await flushPromises()
      document.body
        .querySelector('[role="dialog"] form')!
        .dispatchEvent(new Event('submit', { cancelable: true }))
      await settle()

      expect(movementsApi.payAll).toHaveBeenCalledWith(
        expect.objectContaining({ movements: [{ id: estimate.id, discount: 0 }] }),
      )
      expect(toast.success).toHaveBeenCalledWith('1 pagamento registrado', expect.anything())
    })

    it('closes the value dialog and hands the estimate to the payment dialog', async () => {
      const { wrapper } = await renderEstimate()

      await menuItems(wrapper, 0)
      await choose('Informar valor')
      const dialog = wrapper.getComponent(InformValueDialog)
      dialog.vm.$emit('close')
      await flushPromises()
      expect(dialog.props('movement')).toBeNull()

      await menuItems(wrapper, 0)
      await choose('Pagar')

      expect(wrapper.getComponent(PayMovementDialog).props('movement')).toMatchObject({
        estimated: true,
      })
    })
  })

  describe('the counts of the tabs', () => {
    function forget() {
      vi.mocked(movementsApi.findAll).mockClear()
      vi.mocked(movementsApi.counts).mockClear()
    }

    async function opened(location?: string, total = movements.length) {
      serve()
      vi.mocked(movementsApi.findAll).mockResolvedValue(pageOf(movements, total))
      const rendered = await mountView(MovementListViewUnderTest, 'movements', {}, {}, location)
      await settle()
      forget()
      return rendered
    }

    it('asks for them once when the list opens, with the default period, without waiting for the listing', async () => {
      serve()
      vi.mocked(movementsApi.findAll).mockReturnValue(new Promise(() => undefined))

      await mountView(MovementListViewUnderTest, 'movements')
      await settle()

      expect(countQueries()).toEqual([
        expect.objectContaining({ financialPeriods: ['p-11'], statuses: undefined }),
      ])
      expect(listingCalls(vi.mocked(movementsApi.findAll))).toHaveLength(1)
    })

    it.each([
      ['switching tabs', 'Pagos', { statuses: ['PAID'] }],
      ['sorting', 'Vencimento', { sort: 'dueDate,desc' }],
    ])('does not ask for them again when %s', async (_, button, query) => {
      const { wrapper } = await opened()

      await buttonWithText(wrapper, button).trigger('click')
      await settle()

      expect(listing()).toHaveLength(1)
      expect(lastListing()).toMatchObject(query)
      expect(movementsApi.counts).not.toHaveBeenCalled()
    })

    it('does not ask for them again when turning the page', async () => {
      const { wrapper } = await opened(undefined, 40)

      await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
      await settle()

      expect(listing()).toHaveLength(1)
      expect(lastListing()).toMatchObject({ page: 1 })
      expect(movementsApi.counts).not.toHaveBeenCalled()
    })

    it('asks for them once when the period changes', async () => {
      const { wrapper } = await opened()

      periodSelect(wrapper).vm.$emit('update:modelValue', 'p-10')
      await settle()

      expect(countQueries()).toEqual([expect.objectContaining({ financialPeriods: ['p-10'] })])
    })

    it('asks for them once when the URL changes from outside', async () => {
      const { router } = await opened('/movements?period=p-11')

      await router.push('/movements?period=p-10')
      await settle()

      expect(listing()).toHaveLength(1)
      expect(countQueries()).toEqual([expect.objectContaining({ financialPeriods: ['p-10'] })])
    })

    it('asks for them once after removing a movement', async () => {
      const { wrapper } = await opened()
      vi.mocked(movementsApi.remove).mockResolvedValue(undefined)

      await chooseRowAction(wrapper, 0, 'Excluir')
      useConfirmDialog().accept()
      await settle()

      expect(movementsApi.remove).toHaveBeenCalledTimes(1)
      expect(movementsApi.counts).toHaveBeenCalledTimes(1)
    })

    it('leaves the tabs without a number, and says nothing, when they cannot be had', async () => {
      serve()
      vi.mocked(movementsApi.counts).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(MovementListViewUnderTest, 'movements')
      await settle()

      expect(wrapper.findAll('tbody tr')).toHaveLength(movements.length)
      expect(wrapper.findAll('[data-slot="status-count"]')).toHaveLength(0)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
      expect(toast.error).not.toHaveBeenCalled()
    })
  })

  it('lists with only the periods answered, while the other options load', async () => {
    vi.mocked(financialCostCentersApi.findAll).mockReturnValueOnce(new Promise(() => {}))
    vi.mocked(financialClassificationsApi.findAll).mockReturnValueOnce(new Promise(() => {}))

    await render()

    expect(movementsApi.findAll).toHaveBeenCalled()
  })

  it('reads the wallets again after a payment, without waiting for the list', async () => {
    vi.mocked(movementsApi.pay).mockResolvedValue({} as never)
    const { wrapper } = await render()
    vi.mocked(movementsApi.findAll).mockReturnValue(new Promise(() => {}))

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

  it('does not give the name an unconditional minimum width of its own', async () => {
    const { wrapper } = await render()

    const name = wrapper.get('tbody [data-slot="truncated-text"]')
    expect(name.classes()).toContain('md:min-w-0')
    expect(name.classes()).not.toContain('md:min-w-36')
  })
})

describe('MovementListView reached again through its menu link', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  async function reopen(location?: string) {
    const rendered = await render(location ?? '/movements')
    await settle()
    vi.mocked(movementsApi.findAll).mockClear()
    vi.mocked(movementsApi.counts).mockClear()
    await rendered.router.push('/movements')
    await settle()
    return rendered
  }

  it.each([undefined, '/movements?period=p-10', '/movements?period=all&status=OPEN'])(
    'reapplies the default period and lists it once coming from %s',
    async (location) => {
      const { wrapper, router } = await reopen(location)

      expect(periodSelect(wrapper).props('modelValue')).toBe('p-11')
      expect(router.currentRoute.value.query).toEqual({ period: 'p-11' })
      expect(listing()).toHaveLength(1)
      expect(lastListing().financialPeriods).toEqual(['p-11'])
      expect(lastListing().statuses).toBeUndefined()
      expect(movementsApi.counts).toHaveBeenCalledTimes(1)
    },
  )

  it('keeps every period when the person chose it and goes back with the browser', async () => {
    const { wrapper, router } = await reopen('/movements?period=all')

    router.back()
    await settle()

    expect(periodSelect(wrapper).props('modelValue')).toBe('all')
    expect(router.currentRoute.value.query).toEqual({ period: 'all' })
  })
})

describe('MovementListView left before the periods are read', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('neither writes the period in the next address nor reads anything for the screen', async () => {
    const late = deferred<PagedResponse<FinancialPeriodListView>>()
    serve()
    vi.mocked(financialPeriodsApi.findAll).mockReturnValue(late.promise)
    const { wrapper, router } = await mountView(MovementListViewUnderTest, 'movements')

    wrapper.unmount()
    await router.push('/login')
    late.resolve(pageOf([november, october]))
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    expect(listing()).toHaveLength(0)
    expect(financialPeriodsApi.findResult).not.toHaveBeenCalled()
  })
})

describe('MovementListView after a removal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('reads the summary of the period again', async () => {
    vi.mocked(movementsApi.remove).mockResolvedValue(undefined)
    const { wrapper } = await render()
    expect(financialPeriodsApi.findResult).toHaveBeenCalledTimes(1)

    await chooseRowAction(wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await flushPromises()

    expect(financialPeriodsApi.findResult).toHaveBeenCalledTimes(2)
    expect(financialPeriodsApi.findResult).toHaveBeenLastCalledWith('p-11')
  })
})
