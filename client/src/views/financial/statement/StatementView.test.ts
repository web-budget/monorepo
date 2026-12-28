import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { toast } from 'vue-sonner'
import { financialClassificationsApi, financialCostCentersApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { transfersApi } from '@/api/transfers'
import { reconciliationsApi } from '@/api/reconciliations'
import { walletEntriesApi } from '@/api/walletEntries'
import { walletBalancesApi } from '@/api/walletBalances'
import ContextSelect from '@/components/listing/ContextSelect.vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import SearchControls from '@/components/listing/SearchControls.vue'
import GiveBackDialog from '@/components/transfers/GiveBackDialog.vue'
import ReconcileDialog from '@/components/wallets/ReconcileDialog.vue'
import { buttonWithText, mountView, pageOf, problem, useCompactViewport } from '@/test/crud'
import { deferred } from '@/test/deferred'
import { settle } from '@/test/settle'
import type {
  StatementQuery,
  PagedResponse,
  StatementSummary,
  TransferView,
  WalletEntryView,
  WalletBalanceView,
} from '@/types'
import StatementView from '@/views/financial/statement/StatementView.vue'

vi.mock('@/api/walletEntries')
vi.mock('@/api/reconciliations')
vi.mock('@/api/walletBalances')
vi.mock('@/api/transfers')
vi.mock('@/api/financialPeriods')
vi.mock('@/api/financialLookups')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const wallets = [
  {
    id: 'w-1',
    name: 'Conta corrente',
    type: 'BANK_ACCOUNT',
    bank: 'Banco',
    active: true,
    lastEntryOn: null,
    currentBalance: 4781.65,
  },
  {
    id: 'w-2',
    name: 'Poupança antiga',
    type: 'INVESTMENT',
    bank: 'Banco Alfa',
    active: false,
    lastEntryOn: null,
    currentBalance: -50,
  },
]

const entries: WalletEntryView[] = [
  {
    id: 'e-1',
    createdOn: '2026-11-20T14:02:00',
    name: 'Conta de luz',
    direction: 'DEBIT',
    origin: 'EXPENSE',
    value: 218.35,
    previousBalance: 5000,
    resultingBalance: 4781.65,
    financialPeriod: { id: 'p-1', name: 'Novembro' },
    reference: { type: 'MOVEMENT', id: 'm-1' },
  },
  {
    id: 'e-2',
    createdOn: '2026-11-19T10:00:00',
    name: 'Academia',
    direction: 'CREDIT',
    origin: 'REVERSAL',
    value: 129.9,
    previousBalance: 4900,
    resultingBalance: 5029.9,
    financialPeriod: null,
    reference: { type: 'MOVEMENT', id: 'm-2' },
  },
  {
    id: 'e-3',
    createdOn: '2026-11-18T10:00:00',
    name: 'Ajuste de saldo',
    direction: 'CREDIT',
    origin: 'ADJUSTMENT',
    value: 0.03,
    previousBalance: 4899.97,
    resultingBalance: 4900,
    financialPeriod: null,
    reference: null,
  },
  {
    id: 'e-4',
    createdOn: '2026-11-17T10:00:00',
    name: 'Poupança',
    direction: 'DEBIT',
    origin: 'TRANSFER',
    value: 3000,
    previousBalance: 7900,
    resultingBalance: 4900,
    financialPeriod: null,
    reference: { type: 'TRANSFER', id: 't-1', returnTransfer: false, returnable: true },
  },
  {
    id: 'e-5',
    createdOn: '2026-11-16T10:00:00',
    name: 'Conta digital',
    direction: 'CREDIT',
    origin: 'TRANSFER',
    value: 300,
    previousBalance: 7600,
    resultingBalance: 7900,
    financialPeriod: null,
    reference: { type: 'TRANSFER', id: 't-2', returnTransfer: false, returnable: false },
  },
  {
    id: 'e-6',
    createdOn: '2026-11-15T10:00:00',
    name: 'Conta digital',
    direction: 'DEBIT',
    origin: 'TRANSFER',
    value: 300,
    previousBalance: 7900,
    resultingBalance: 7600,
    financialPeriod: null,
    reference: { type: 'TRANSFER', id: 't-3', returnTransfer: true, returnable: false },
  },
  {
    id: 'e-7',
    createdOn: '2026-11-14T10:00:00',
    name: 'Conta digital',
    direction: 'CREDIT',
    origin: 'TRANSFER',
    value: 300,
    previousBalance: 7600,
    resultingBalance: 7900,
    financialPeriod: null,
    reference: { type: 'TRANSFER', id: 't-4', returnTransfer: true, returnable: false },
  },
]

const reconciledEntry: WalletEntryView = {
  id: 'e-8',
  createdOn: '2026-11-13T10:00:00',
  name: 'Tarifa do banco',
  direction: 'DEBIT',
  origin: 'ADJUSTMENT',
  value: 12.4,
  previousBalance: 100,
  resultingBalance: 87.6,
  financialPeriod: null,
  reference: { type: 'RECONCILIATION', id: 'r-1' },
}

const compartmentEntry: WalletEntryView = {
  ...reconciledEntry,
  id: 'e-9',
  name: 'Viagem',
  direction: 'CREDIT',
  origin: 'COMPARTMENT',
  reference: { type: 'COMPARTMENT', id: 'k-1', movementId: 'cm-1' },
}

const summary: StatementSummary = {
  credits: { total: 18886.53, count: 7 },
  debits: { total: 14074.16, count: 1 },
  lastEntryOn: '2026-11-20T10:05:00',
}

const transfer: TransferView = {
  id: 't-1',
  createdOn: '2026-11-17T10:00:00',
  value: 3000,
  description: null,
  fromWallet: { id: 'w-1', name: 'Conta corrente' },
  toWallet: { id: 'w-3', name: 'Poupança' },
  returnOf: null,
  returnedBy: null,
  returnable: true,
}

function serve(content = entries, walletList: object[] = wallets) {
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf(walletList as never[]))
  vi.mocked(walletBalancesApi.findById).mockResolvedValue({
    currentBalance: 4781.65,
  } as WalletBalanceView)
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(
    pageOf([{ id: 'p-1', name: 'Novembro' }] as never[]),
  )
  vi.mocked(financialCostCentersApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(financialClassificationsApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(content))
  vi.mocked(walletEntriesApi.findSummary).mockResolvedValue(summary)
  vi.mocked(transfersApi.findById).mockResolvedValue(transfer)
}

function calls() {
  return vi.mocked(walletEntriesApi.findStatement).mock.calls
}

function lastQuery(): StatementQuery {
  return calls().slice(-1)[0]![1]
}

async function render(location?: string, content = entries, walletList: object[] = wallets) {
  serve(content, walletList)
  return mountView(StatementView, 'statement', {}, {}, location, extraRoutes)
}

const leaf = { render: () => h('div') }
const extraRoutes = [
  { path: '/transfers/:id/detail', name: 'transfers.detail', component: leaf },
  { path: '/movements/create', name: 'movements.create', component: leaf },
  { path: '/financial/balances/:id/detail', name: 'balances.detail', component: leaf },
  {
    path: '/financial/balances/:id/compartments/:compartmentId/detail',
    name: 'balances.compartments.detail',
    component: leaf,
  },
  { path: '/imports/create', name: 'imports.create', component: leaf },
]

type Wrapper = Awaited<ReturnType<typeof render>>['wrapper']

function walletSelect(wrapper: Wrapper) {
  return wrapper.getComponent(ContextSelect)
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

async function typeInSheet(label: string, text: string) {
  const input = sheetField(label)
  input.value = text
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

async function typeDateInSheet(label: string, text: string) {
  await typeInSheet(label, text)
  sheetField(label).dispatchEvent(new Event('blur'))
  await flushPromises()
}

async function openSheet(wrapper: Wrapper) {
  await buttonWithText(wrapper, 'Filtros avançados').trigger('click')
  await flushPromises()
}

async function applyInSheet() {
  sheetButton('Ver').click()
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

function chipTexts(wrapper: Wrapper) {
  return wrapper.findAll('[data-slot="filter-chip"]').map((chip) => chip.text().replace(/\s/g, ' '))
}

describe('StatementView', () => {
  it('opens an entry with the keyboard alone', async () => {
    const { wrapper, router } = await render()
    const push = vi.spyOn(router, 'push')
    const row = wrapper.find('tbody tr')

    expect(row.attributes('tabindex')).toBe('0')
    await row.trigger('keydown', { key: 'Enter' })

    expect(push).toHaveBeenCalledTimes(1)
  })

  it('shows the error and drops the totals when the summary fails', async () => {
    const { wrapper } = await render()
    vi.mocked(walletEntriesApi.findSummary).mockRejectedValue(problem(500))

    walletSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    for (const card of ['credits', 'debits']) {
      expect(wrapper.find(`[data-slot="${card}"] [data-slot="currency"]`).exists()).toBe(false)
      expect(wrapper.find(`[data-slot="${card}"]`).text()).not.toContain('linha')
    }
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(reconciliationsApi.findBalance).mockResolvedValue({
      freeBalance: 4781.65,
      totalBalance: 4781.65,
      compartments: [],
    })
    document.body.replaceChildren()
    useCompactViewport(false)
  })

  it('asks for the totals again on the next page after they failed', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')
    vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(entries, 40))
    vi.mocked(walletEntriesApi.findSummary).mockRejectedValue(problem(500))
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    vi.mocked(walletEntriesApi.findSummary).mockResolvedValue(summary)
    const asked = vi.mocked(walletEntriesApi.findSummary).mock.calls.length

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
    await flushPromises()

    expect(walletEntriesApi.findSummary).toHaveBeenCalledTimes(asked + 1)
    expect(wrapper.find('[data-slot="credits"] [data-slot="currency"]').exists()).toBe(true)
  })

  it('keeps the lines and the totals of the last tab when an earlier answer arrives late', async () => {
    const { wrapper } = await render()
    const credits = deferred<PagedResponse<WalletEntryView>>()
    const creditTotals = deferred<StatementSummary>()
    vi.mocked(walletEntriesApi.findStatement)
      .mockReturnValueOnce(credits.promise)
      .mockResolvedValueOnce(pageOf([entries[0]!]))
    vi.mocked(walletEntriesApi.findSummary)
      .mockReturnValueOnce(creditTotals.promise)
      .mockResolvedValueOnce({ ...summary, debits: { total: 218.35, count: 1 } })

    await buttonWithText(wrapper, 'Créditos').trigger('click')
    await flushPromises()
    await buttonWithText(wrapper, 'Débitos').trigger('click')
    await flushPromises()
    credits.resolve(pageOf([entries[1]!]))
    creditTotals.resolve({ ...summary, debits: { total: 999.99, count: 9 } })
    await settle()

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.text()).toContain('Conta de luz')
    expect(wrapper.text()).toContain('218,35')
    expect(wrapper.text()).not.toContain('999,99')
  })

  describe('the wallet it opens on', () => {
    it('is the active wallet with the most recent line', async () => {
      const { router } = await render(undefined, entries, [
        { ...wallets[0]!, lastEntryOn: '2026-11-10T10:00:00' },
        { ...wallets[0]!, id: 'w-3', name: 'Poupança', lastEntryOn: '2026-11-20T10:05:00' },
        { ...wallets[1]!, lastEntryOn: '2026-11-21T10:05:00' },
      ])

      expect(calls()[0]![0]).toBe('w-3')
      expect(router.currentRoute.value.query).toEqual({ wallet: 'w-3' })
    })

    it('is the first active wallet in alphabetical order when none has lines', async () => {
      const { router } = await render(undefined, entries, [
        { ...wallets[0]!, id: 'w-3', name: 'Poupança' },
        wallets[0]!,
      ])

      expect(calls()[0]![0]).toBe('w-1')
      expect(router.currentRoute.value.query).toEqual({ wallet: 'w-1' })
    })
  })

  it('introduces the wallet with the import first, then the reconciliation and the transfer', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Extrato')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'Mudanças de saldo de Conta corrente.',
    )
    expect(wrapper.find('[data-slot="page-actions"]').text()).toBe(
      'Importar extratoConciliarTransferir',
    )
    expect(wrapper.find('a[href="/financial/transfers/create?from=w-1"]').exists()).toBe(true)
    expect(wrapper.find('a[href="/imports/create?wallet=w-1"]').exists()).toBe(true)
  })

  it('puts the wallet in the header, without Todas, and no longer in a summary card', async () => {
    const { wrapper } = await render()

    const header = wrapper.get('[data-slot="page-context"]')
    expect(header.text()).toContain('Carteira')
    expect(header.text()).toContain('Conta corrente, Banco')
    expect(walletSelect(wrapper).props('options')).toEqual([
      { value: 'w-1', label: 'Conta corrente, Banco' },
      { value: 'w-2', label: 'Poupança antiga, Banco Alfa (inativa)' },
    ])
    expect(walletSelect(wrapper).props('modelValue')).toBe('w-1')
    expect(wrapper.text()).not.toContain('Conta bancária, Banco')
    expect(
      wrapper.findAll('[data-slot="balance"], [data-slot="credits"], [data-slot="debits"]'),
    ).toHaveLength(3)
  })

  it('shows the balance with its last update and the totals of the filter', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('[data-slot="balance"]').text()).toMatch(/R\$\s4\.781,65/)
    expect(wrapper.find('[data-slot="balance"]').text()).toContain('Atualizado em 20/11/2026 10:05')
    expect(wrapper.find('[data-slot="credits"]').text()).toContain('Créditos no filtro')
    const credits = wrapper.find('[data-slot="credits"] [data-slot="currency"]')
    expect(credits.text()).toMatch(/^R\$\s18\.886,53$/)
    expect(credits.classes()).toContain('text-income')
    expect(wrapper.find('[data-slot="credits"]').text()).toContain('7 linhas')
    expect(wrapper.find('[data-slot="debits"]').text()).toContain('Débitos no filtro')
    const debits = wrapper.find('[data-slot="debits"] [data-slot="currency"]')
    expect(debits.text()).toMatch(/^R\$\s14\.074,16$/)
    expect(debits.classes()).toContain('text-expense')
    expect(wrapper.find('[data-slot="debits"]').text()).toContain('1 linha')
  })

  it('shows red when the balance is negative and no update date without lines', async () => {
    serve(entries, [{ ...wallets[0], currentBalance: -50 }, wallets[1]!])
    vi.mocked(walletEntriesApi.findSummary).mockResolvedValue({
      credits: { total: 0, count: 0 },
      debits: { total: 0, count: 0 },
      lastEntryOn: null,
    })

    const { wrapper } = await mountView(StatementView, 'statement', {}, {}, undefined, extraRoutes)

    expect(wrapper.find('[data-slot="balance"] .text-expense').exists()).toBe(true)
    expect(wrapper.find('[data-slot="balance"]').text()).not.toContain('Atualizado')
    expect(wrapper.find('[data-slot="credits"]').text()).toContain('0 linhas')
  })

  it('has the tabs, the search, Filtros avançados and Limpar in one bar, in this order', async () => {
    const { wrapper } = await render()

    const card = wrapper.get('[data-slot="filter-card"]')
    expect(card.findAll('[aria-pressed]').map((button) => button.text())).toEqual([
      'Créditos',
      'Débitos',
      'Todos',
    ])
    expect(buttonWithText(wrapper, 'Todos').attributes('aria-pressed')).toBe('true')
    expect(card.find('input[type="search"]').attributes('placeholder')).toBe('Nome do lançamento')
    const order = [
      buttonWithText(wrapper, 'Créditos').element,
      wrapper.find('form[role="search"]').element,
      buttonWithText(wrapper, 'Filtros avançados').element,
      buttonWithText(wrapper, 'Limpar').element,
    ]
    order.slice(1).forEach((element, index) => {
      expect(
        Boolean(order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true)
    })
    expect(card.find('[data-slot="filters"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  describe('the lines', () => {
    it('shows the operation badge, the label, the signed values and the balances', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('tbody tr')
      expect(rows).toHaveLength(7)
      expect(rows[0]!.text()).toContain('20/11/2026 14:02')
      expect(rows[0]!.text()).toContain('Despesa')
      expect(rows[0]!.text()).toContain('Conta de luz')
      expect(rows[0]!.text()).toContain('218,35')
      expect(rows[0]!.text()).not.toMatch(/[−+]/)
      expect(rows[0]!.text()).not.toContain('R$')
      expect(rows[0]!.text()).toContain('5.000,00')
      expect(rows[0]!.text()).toContain('4.781,65')
      expect(rows[1]!.text()).toContain('Estorno de Academia')
      expect(rows[1]!.text()).toContain('129,90')
      expect(rows[1]!.text()).not.toMatch(/[−+]/)
      expect(rows[1]!.attributes('data-state')).toBe('selected')
      expect(rows[0]!.attributes('data-state')).toBeUndefined()
      expect(rows[2]!.text()).toContain('Ajuste')
      expect(rows[2]!.text()).toContain('Ajuste de saldo')
    })

    it('colors the value by direction, with no sign', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('tbody tr')
      expect(rows[0]!.find('[data-slot="currency"]').classes()).toContain('text-expense')
      expect(rows[1]!.find('[data-slot="currency"]').classes()).toContain('text-income')
    })

    it('signs and colors only a negative balance in the balance columns', async () => {
      const { wrapper } = await render(undefined, [
        { ...entries[0]!, previousBalance: -100, resultingBalance: -318.35 },
        { ...entries[1]!, previousBalance: -50, resultingBalance: 0 },
        { ...entries[2]!, previousBalance: 10, resultingBalance: 20 },
      ])

      const cells = (row: number) =>
        wrapper.findAll('tbody tr')[row]!.findAll('[data-slot="currency"]').slice(1)
      expect(cells(0).map((cell) => cell.text())).toEqual(['−100,00', '−318,35'])
      expect(cells(0).every((cell) => cell.classes().includes('text-expense'))).toBe(true)
      expect(cells(1).map((cell) => cell.text())).toEqual(['−50,00', '0,00'])
      expect(cells(1)[1]!.classes()).not.toContain('text-expense')
      expect(cells(2).map((cell) => cell.text())).toEqual(['10,00', '20,00'])
      expect(cells(2).some((cell) => cell.classes().includes('text-expense'))).toBe(false)
    })

    it('says to, from, return to and return from on the transfers', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('tbody tr')
      expect(rows[3]!.text()).toContain('Para Poupança')
      expect(rows[4]!.text()).toContain('De Conta digital')
      expect(rows[5]!.text()).toContain('Devolução para Conta digital')
      expect(rows[6]!.text()).toContain('Devolução de Conta digital')
    })

    it('names the invoice payment operation', async () => {
      const { wrapper } = await render(undefined, [{ ...entries[0]!, origin: 'INVOICE_PAYMENT' }])

      expect(wrapper.find('tbody tr').text()).toContain('Pagamento de fatura')
    })

    it('links to the origin from the actions cell, after the return button', async () => {
      const { wrapper } = await render()

      const actions = wrapper
        .findAll('tbody tr')
        .map((row) => row.findAll('td'))
        .map((cells) => cells[cells.length - 1]!)
      expect(actions[0]!.find('a').attributes('href')).toBe('/financial/movements/m-1/detail')
      expect(actions[0]!.find('a svg').classes()).toContain('lucide-arrow-up-right')
      expect(actions[2]!.text()).toBe('—')
      expect(actions[3]!.findAll('button, a').map((control) => control.element.tagName)).toEqual([
        'BUTTON',
        'A',
      ])
      expect(actions[3]!.find('a').attributes('href')).toBe('/financial/transfers/t-1/detail')
    })

    it('opens the movement, the transfer or the entry itself from the row', async () => {
      const { wrapper, router } = await render()
      const rows = () => wrapper.findAll('tbody tr')

      await rows()[0]!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/financial/movements/m-1/detail')

      await router.push('/statement?wallet=w-1')
      await flushPromises()
      await rows()[3]!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/financial/transfers/t-1/detail')

      await router.push('/statement?wallet=w-1')
      await flushPromises()
      await rows()[2]!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/financial/statement/w-1/e-3/detail')
    })

    it('opens the origin from its link without going through the row', async () => {
      const { wrapper, router } = await render()

      await wrapper.find('a[href="/financial/movements/m-1/detail"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/financial/movements/m-1/detail')
    })

    it('leads the arrow of an adjustment with a reconciliation to the wallet, with the reconciliation open', async () => {
      const { wrapper } = await render(undefined, [...entries.slice(0, 3), reconciledEntry])

      const row = wrapper.findAll('tbody tr')[3]!
      expect(row.text()).toContain('Tarifa do banco')
      const link = row.find('a')
      expect(link.attributes('href')).toBe('/financial/balances/w-1/detail?reconciliation=r-1')
      expect(link.attributes('aria-label')).toBe('Abrir a conciliação de Tarifa do banco')
      expect(link.find('svg').classes()).toContain('lucide-arrow-up-right')
    })

    it('opens the entry itself from the row of a reconciled adjustment, not the wallet', async () => {
      const { wrapper, router } = await render(undefined, [reconciledEntry])

      await wrapper.find('tbody tr').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/financial/statement/w-1/e-8/detail')
    })

    it('opens the wallet with the reconciliation from the arrow, without going through the row', async () => {
      const { wrapper, router } = await render(undefined, [reconciledEntry])

      await wrapper.find('tbody a').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe(
        '/financial/balances/w-1/detail?reconciliation=r-1',
      )
    })

    it('offers to see the reconciliation on the card of the adjustment, and nothing else of the origin', async () => {
      useCompactViewport(true)

      const { wrapper } = await render(undefined, [reconciledEntry, ...entries.slice(0, 3)])

      const cards = wrapper.findAll('[data-layout="compact"] > div')
      expect(cards[0]!.find('a').text()).toBe('Ver conciliação')
      expect(cards[0]!.find('a').attributes('href')).toBe(
        '/financial/balances/w-1/detail?reconciliation=r-1',
      )
      expect(cards[1]!.find('a').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('MOVEMENT')
      expect(cards[3]!.find('a').exists()).toBe(false)
      expect(cards[3]!.text()).not.toContain('—')
    })

    it('shows the lines as compact cards on a small screen', async () => {
      useCompactViewport(true)

      const { wrapper } = await render()

      const card = wrapper.find('[data-layout="compact"]')
      expect(card.text()).toContain('Conta de luz')
      expect(card.text()).toContain('Saldo anterior: 5.000,00')
      expect(card.text()).toContain('Saldo atual: 4.781,65')
    })
  })

  describe('giving a transfer back', () => {
    it('offers the button only on the transfers that can be returned', async () => {
      const { wrapper } = await render()

      const rows = wrapper.findAll('tbody tr')
      expect(rows[3]!.text()).toContain('Devolver')
      expect(rows[4]!.text()).not.toContain('Devolver')
      expect(rows[0]!.text()).not.toContain('Devolver')
    })

    it('opens the dialog with the transfer of the line and returns it', async () => {
      vi.mocked(transfersApi.giveBack).mockResolvedValue('t-9')
      const { wrapper, router } = await render()

      await wrapper.findAll('tbody tr')[3]!.find('button').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(GiveBackDialog)
      expect(transfersApi.findById).toHaveBeenCalledWith('t-1')
      expect(dialog.props('transfer')).toMatchObject({ id: 't-1' })

      dialog.vm.$emit('confirm', dialog.props('transfer'))
      await flushPromises()

      expect(transfersApi.giveBack).toHaveBeenCalledWith('t-1')
      expect(router.currentRoute.value.params.id).toBe('t-9')
    })

    it('closes the dialog without returning', async () => {
      const { wrapper } = await render()

      await wrapper.findAll('tbody tr')[3]!.find('button').trigger('click')
      await flushPromises()
      wrapper.getComponent(GiveBackDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(GiveBackDialog).props('transfer')).toBeNull()
      expect(transfersApi.giveBack).not.toHaveBeenCalled()
    })

    it('shows the server error when the transfer cannot be read', async () => {
      const { wrapper } = await render()
      vi.mocked(transfersApi.findById).mockRejectedValue(problem(500))

      await wrapper.findAll('tbody tr')[3]!.find('button').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
      expect(wrapper.getComponent(GiveBackDialog).props('transfer')).toBeNull()
    })
  })

  describe('the actions column', () => {
    const returnable = entries[3]!
    const notReturnable = entries.filter((entry) => entry !== returnable)
    const withoutActions = notReturnable.map((entry) => ({ ...entry, reference: null }))

    function cellsPerRow(wrapper: Wrapper) {
      return [
        wrapper.findAll('thead th').length,
        ...wrapper.findAll('tbody tr').map((row) => row.findAll('td').length),
      ]
    }

    function hasActionsHeader(wrapper: Wrapper) {
      return wrapper.findAll('thead th').some((header) => header.text() === 'Ações')
    }

    it('is left out when no line of the page has an origin or can be returned', async () => {
      const { wrapper } = await render(undefined, withoutActions)

      expect(hasActionsHeader(wrapper)).toBe(false)
      expect(new Set(cellsPerRow(wrapper))).toEqual(new Set([6]))
    })

    it('is already there while the first page loads, so the columns do not jump', async () => {
      serve(withoutActions, wallets)
      vi.mocked(walletEntriesApi.findStatement).mockReturnValue(new Promise(() => {}))

      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        '/statement?wallet=w-1',
        extraRoutes,
      )

      expect(hasActionsHeader(wrapper)).toBe(true)
    })

    it('stays for the origin links when no line of the page can be returned', async () => {
      const { wrapper } = await render(undefined, notReturnable)

      expect(hasActionsHeader(wrapper)).toBe(true)
      expect(new Set(cellsPerRow(wrapper))).toEqual(new Set([7]))
    })

    it('shows on every line when one line of the page can be returned', async () => {
      const { wrapper } = await render()

      expect(hasActionsHeader(wrapper)).toBe(true)
      expect(new Set(cellsPerRow(wrapper))).toEqual(new Set([7]))
    })

    it('comes and goes as the page changes', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')
      vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(entries, 40))
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(hasActionsHeader(wrapper)).toBe(true)

      vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(withoutActions, 40))
      await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
      await flushPromises()
      expect(hasActionsHeader(wrapper)).toBe(false)

      vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(entries, 40))
      await wrapper.find('button[aria-label="Página anterior"]').trigger('click')
      await flushPromises()
      expect(hasActionsHeader(wrapper)).toBe(true)
    })
  })

  it('opens with the state of the URL, which stays there', async () => {
    const location =
      '/statement?wallet=w-1&status=CREDIT&filter=luz&from=2026-11-01&to=2026-11-30&period=p-1&origin=EXPENSE&min=10&max=500&sort=value,asc'

    const { router } = await render(location)

    expect(calls()[0]![1]).toEqual({
      filter: 'luz',
      direction: 'CREDIT',
      from: '2026-11-01',
      to: '2026-11-30',
      financialPeriod: 'p-1',
      origins: ['EXPENSE'],
      minValue: 10,
      maxValue: 500,
      page: 0,
      size: 25,
      sort: 'value,asc',
    })
    expect(vi.mocked(walletEntriesApi.findSummary).mock.calls[0]![1]).toEqual({
      filter: 'luz',
      direction: 'CREDIT',
      from: '2026-11-01',
      to: '2026-11-30',
      financialPeriod: 'p-1',
      origins: ['EXPENSE'],
      minValue: 10,
      maxValue: 500,
    })
    expect(router.currentRoute.value.fullPath).toBe(location)
  })

  it('ignores an unknown operation and a value that is not a number', async () => {
    await render('/statement?wallet=w-1&origin=BOGUS&min=abc')

    expect(lastQuery().origins).toBeUndefined()
    expect(lastQuery().minValue).toBeUndefined()
  })

  it('takes an invalid operation and an invalid amount out of the URL', async () => {
    const { router } = await render(
      '/statement?wallet=w-1&origin=BOGUS&min=abc&max=xyz&from=2026-11-01',
    )

    expect(router.currentRoute.value.query).toEqual({ wallet: 'w-1', from: '2026-11-01' })
  })

  describe('advanced filters', () => {
    afterEach(() => wait(300))

    it('opens the drawer with Data, Período, Operação and Valor, in this order', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')

      await openSheet(wrapper)

      const text = sheet()!.textContent!
      const positions = ['Data', 'Período', 'Operação', 'Valor'].map((label) => text.indexOf(label))
      expect(positions.every((position) => position >= 0)).toBe(true)
      expect([...positions].sort((first, second) => first - second)).toEqual(positions)
      expect(
        [...sheet()!.querySelectorAll('input')].map((input) => input.getAttribute('aria-label')),
      ).toEqual(['De', 'Até', 'Mínimo', 'Máximo'])
      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 7 lançamentos')
    })

    it('says lançamento in the singular', async () => {
      const { wrapper } = await render('/statement?wallet=w-1', [entries[0]!])

      await openSheet(wrapper)

      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 1 lançamento')
    })

    it('offers Todos first in the periods and Todas first in the operations, each with a search', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')
      await openSheet(wrapper)

      sheet()!.querySelector<HTMLElement>('button[aria-label="Período"]')!.click()
      await flushPromises()
      expect(
        [...document.body.querySelectorAll('[role="option"]')].map((item) =>
          item.textContent?.trim(),
        ),
      ).toEqual(['Todos', 'Novembro'])
      expect(
        document.body.querySelector('input[role="combobox"]')!.getAttribute('placeholder'),
      ).toBe('Buscar período')
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()

      sheet()!.querySelector<HTMLElement>('button[aria-label="Operação"]')!.click()
      await flushPromises()
      expect(
        [...document.body.querySelectorAll('[role="option"]')].map((item) =>
          item.textContent?.trim(),
        )[0],
      ).toBe('Todas')
      expect(
        document.body.querySelector('input[role="combobox"]')!.getAttribute('placeholder'),
      ).toBe('Buscar operação')
    })

    it('applies only with the main button: the table, the summary, the URL, the tags and the badge', async () => {
      const { wrapper, router } = await render('/statement?wallet=w-1')
      await openSheet(wrapper)
      await typeDateInSheet('De', '01/11/2026')
      await typeDateInSheet('Até', '30/11/2026')
      await chooseInSheetCombobox('Período', 'Novembro')
      await chooseInSheetCombobox('Operação', 'Transferência')
      await typeInSheet('Mínimo', '50000')
      await typeInSheet('Máximo', '500000')
      await wait(300)
      const loads = calls().length
      expect(chipTexts(wrapper)).toEqual([])

      await applyInSheet()

      expect(calls()).toHaveLength(loads + 1)
      expect(lastQuery()).toMatchObject({
        from: '2026-11-01',
        to: '2026-11-30',
        financialPeriod: 'p-1',
        origins: ['TRANSFER'],
        minValue: 500,
        maxValue: 5000,
        page: 0,
      })
      expect(vi.mocked(walletEntriesApi.findSummary).mock.calls.slice(-1)[0]![1]).toMatchObject({
        origins: ['TRANSFER'],
        minValue: 500,
      })
      expect(router.currentRoute.value.query).toEqual({
        wallet: 'w-1',
        from: '2026-11-01',
        to: '2026-11-30',
        period: 'p-1',
        origin: 'TRANSFER',
        min: '500',
        max: '5000',
      })
      expect(chipTexts(wrapper)).toEqual([
        'Data: 01/11 a 30/11/2026',
        'Período: Novembro',
        'Operação: Transferência',
        'Valor: R$ 500,00 a R$ 5.000,00',
      ])
      expect(sheet()).toBeNull()
      expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('4')
    })

    it('recounts with the search and the tab of the bar and the wallet, without changing the table', async () => {
      const { wrapper } = await render('/statement?wallet=w-1&status=DEBIT&filter=luz')
      await openSheet(wrapper)
      const loads = calls().length

      await typeInSheet('Mínimo', '10000')
      await wait(300)
      await flushPromises()

      expect(calls().slice(-1)[0]![0]).toBe('w-1')
      expect(lastQuery()).toMatchObject({
        filter: 'luz',
        direction: 'DEBIT',
        minValue: 100,
        page: 0,
        size: 1,
      })
      expect(calls().length).toBe(loads + 1)
      expect(wrapper.findAll('[data-slot="filter-chip"]')).toHaveLength(0)
    })

    it('writes one end of each range alone, from the URL', async () => {
      const { wrapper } = await render('/statement?wallet=w-1&max=500&from=2026-11-01')

      expect(chipTexts(wrapper)).toEqual(['Data: a partir de 01/11/2026', 'Valor: até R$ 500,00'])
    })

    it('keeps an invalid date out of the query', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')
      await openSheet(wrapper)

      await typeDateInSheet('De', '31/02/2026')
      await applyInSheet()

      expect(lastQuery().from).toBeUndefined()
      expect(chipTexts(wrapper)).toEqual([])
    })

    it('shows the tag of a period or an operation without a value while they are not known', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf([]))
      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        '/statement?wallet=w-1&period=p-9',
        extraRoutes,
      )

      expect(chipTexts(wrapper)).toEqual(['Período:'])
    })

    it('discards the draft when the drawer is closed without the main button', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')
      await openSheet(wrapper)
      await typeInSheet('Mínimo', '10000')
      const loads = calls().length

      sheet()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()

      expect(sheet()).toBeNull()
      expect(calls()).toHaveLength(loads)
      expect(chipTexts(wrapper)).toEqual([])
    })

    it('opens the drawer from the text of a tag, with what is applied', async () => {
      const { wrapper } = await render('/statement?wallet=w-1&min=100')

      await wrapper.get('[data-slot="filter-chip"] button').trigger('click')
      await flushPromises()

      expect(sheetField('Mínimo').value.replace(/\s/g, ' ')).toBe('R$ 100,00')
    })

    it('removes only its own filter with the X of a tag, at once', async () => {
      const { wrapper, router } = await render(
        '/statement?wallet=w-1&from=2026-11-01&period=p-1&origin=TRANSFER&min=100',
      )

      for (const [name, query] of [
        ['Data', { period: 'p-1', origin: 'TRANSFER', min: '100' }],
        ['Período', { origin: 'TRANSFER', min: '100' }],
        ['Operação', { min: '100' }],
        ['Valor', {}],
      ] as const) {
        await wrapper.get(`button[aria-label="Remover o filtro ${name}"]`).trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query).toEqual({ wallet: 'w-1', ...query })
      }
      expect(lastQuery()).toMatchObject({
        from: undefined,
        financialPeriod: undefined,
        origins: undefined,
        minValue: undefined,
      })
      expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    })

    it('counts only the filters of the drawer in the badge, not the wallet', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')

      expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
      walletSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
      await flushPromises()
      expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
    })

    it('puts the wallet under the title, the square button and the tags with Limpar last, on a phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render('/statement?wallet=w-1&min=100')

      expect(wrapper.get('[data-slot="page-context"]').classes()).toContain('max-md:basis-full')
      expect(
        wrapper.get('button[aria-label="Filtros avançados (1 aplicado)"]').classes(),
      ).toContain('size-10')
      const row = wrapper.get('[data-slot="filter-chips-row"]')
      expect(row.text()).toContain('Valor')
      expect(row.text()).toContain('Limpar')
    })
  })

  describe('Limpar', () => {
    it('is on with a tab, the search or a filter of the drawer', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')
      expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()

      await buttonWithText(wrapper, 'Débitos').trigger('click')
      await flushPromises()
      expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

      const { wrapper: drawer } = await render('/statement?wallet=w-1&origin=TRANSFER')
      expect(buttonWithText(drawer, 'Limpar').attributes('disabled')).toBeUndefined()
    })

    it('puts the search, the tab and the drawer back to the default, and keeps the wallet', async () => {
      const { wrapper, router } = await render(
        '/statement?wallet=w-2&status=CREDIT&filter=luz&from=2026-11-01&min=10',
      )

      await buttonWithText(wrapper, 'Limpar').trigger('click')
      await flushPromises()

      expect(calls().slice(-1)[0]![0]).toBe('w-2')
      expect(lastQuery()).toMatchObject({
        filter: undefined,
        direction: undefined,
        from: undefined,
        minValue: undefined,
        page: 0,
      })
      expect(router.currentRoute.value.query).toEqual({ wallet: 'w-2' })
      expect(buttonWithText(wrapper, 'Todos').attributes('aria-pressed')).toBe('true')
      expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
    })
  })

  it.each([
    ['page-changed', { currentPage: 1, pageSize: 25 }],
    ['table-sorted', { sortField: 'value', sortOrder: 'asc' }],
  ])('reads only the lines again on %s', async (event, payload) => {
    const { wrapper } = await render('/statement?wallet=w-1')
    vi.mocked(walletEntriesApi.findSummary).mockClear()
    const before = calls().length

    wrapper.getComponent(ItemsTable).vm.$emit(event, payload)
    await flushPromises()

    expect(calls().length).toBe(before + 1)
    expect(walletEntriesApi.findSummary).not.toHaveBeenCalled()
  })

  it('reads the totals again when turning the page with a search typed and not sent', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')
    vi.mocked(walletEntriesApi.findSummary).mockClear()

    wrapper.getComponent(SearchControls).vm.$emit('update:filter', 'mercado')
    wrapper.getComponent(ItemsTable).vm.$emit('page-changed', { currentPage: 1, pageSize: 25 })
    await flushPromises()

    expect(walletEntriesApi.findSummary).toHaveBeenCalledTimes(1)
  })

  it('changes the wallet and shows its balance from the list', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')

    walletSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    expect(calls().slice(-1)[0]![0]).toBe('w-2')
    expect(walletEntriesApi.findSummary).toHaveBeenLastCalledWith('w-2', expect.anything())
    expect(walletBalancesApi.findById).not.toHaveBeenCalled()
    expect(wrapper.find('[data-slot="balance"]').text()).toMatch(/−R\$\s50,00/)
  })

  it('sorts, searches and clears the search', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')

    await buttonWithText(wrapper, 'Valor (R$)').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('value,asc')

    await wrapper.find('input').setValue('luz')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(lastQuery()).toMatchObject({ filter: 'luz', page: 0 })

    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
    await flushPromises()
    expect(lastQuery().filter).toBeUndefined()
  })

  it('marks the date column as sorted in the default order, as the design does', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')

    expect(wrapper.find('th[aria-sort="descending"]').text()).toContain('Data e hora')
  })

  it('goes to the next page and changes the page size', async () => {
    const { wrapper } = await render('/statement?wallet=w-1')
    vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(entries, 40))
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({ page: 1, size: 25 })
    expect(wrapper.text()).toContain('linhas')
  })

  describe('states', () => {
    it('says the wallet has no entries and offers to post a movement', async () => {
      const { wrapper, router } = await render('/statement?wallet=w-1', [])

      const state = wrapper.find('[data-state="empty"]')
      expect(state.text()).toContain('Conta corrente ainda não tem lançamentos')
      expect(state.text()).toContain('Lance uma receita para dar saldo.')

      await state.find('button').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('movements.create')
    })

    it('shows the empty state without wallets and loads nothing', async () => {
      const { wrapper } = await render(undefined, entries, [])

      expect(wrapper.find('[data-state="empty"]').exists()).toBe(true)
      expect(walletEntriesApi.findStatement).not.toHaveBeenCalled()
    })

    it('says nothing matched the filters and clears them', async () => {
      const { wrapper } = await render('/statement?wallet=w-1&origin=INCOME', [])

      const state = wrapper.find('[data-state="no-result"]')
      expect(state.text()).toContain('Nenhuma linha no extrato com esses filtros')
      expect(state.text()).toContain('Mude os filtros ou limpe a busca.')
      await state.find('button').trigger('click')
      await flushPromises()

      expect(calls().length).toBeGreaterThan(1)
    })

    it('names the search that found nothing', async () => {
      const { wrapper } = await render('/statement?wallet=w-1&filter=zzz', [])

      expect(wrapper.find('[data-state="no-result"]').text()).toContain(
        'Nenhuma linha no extrato encontrada para “zzz”',
      )
    })

    it('shows the error state with the design text and retries', async () => {
      serve()
      vi.mocked(walletEntriesApi.findStatement).mockRejectedValue(problem(500))
      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        undefined,
        extraRoutes,
      )
      const state = wrapper.find('[data-state="error"]')
      expect(state.text()).toContain('Não foi possível carregar o extrato')
      expect(state.text()).toContain('O servidor não respondeu. Seus filtros continuam na URL.')

      vi.mocked(walletEntriesApi.findStatement).mockResolvedValue(pageOf(entries))
      await state.find('button').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
    })

    it('shows the server error when the options cannot be loaded', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        undefined,
        extraRoutes,
      )

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    })

    it('shows the server error when the wallets cannot be read', async () => {
      serve()
      vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        undefined,
        extraRoutes,
      )

      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeDefined()
    })
  })

  describe('opened again, with the lines of the previous visit still in the store', () => {
    const previousVisit = {
      statement: {
        pageResponse: {
          content: [reconciledEntry, compartmentEntry],
          totalElements: 2,
          totalPages: 1,
          size: 25,
          number: 0,
        },
      },
    }

    it('keeps the table loading, without those lines, until the first load ends', async () => {
      serve()
      let listWallets = () => {}
      vi.mocked(walletBalancesApi.findAll).mockReturnValue(
        new Promise((resolve) => {
          listWallets = () => resolve(pageOf(wallets as never[]))
        }),
      )

      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        previousVisit,
        undefined,
        extraRoutes,
      )

      expect(wrapper.text()).not.toContain('Tarifa do banco')
      expect(wrapper.text()).not.toContain('Viagem')
      expect(wrapper.find('[aria-label="Carregando..."]').exists()).toBe(true)

      listWallets()
      await flushPromises()

      expect(wrapper.text()).toContain('Conta de luz')
    })
  })

  describe('reconciling the wallet', () => {
    it('reconciles from the dialog, tells the credit and reloads', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 12.4 },
      } as never)
      const { wrapper } = await render('/statement?wallet=w-1')

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      expect(dialog.props('wallet')).toEqual({
        id: 'w-1',
        name: 'Conta corrente',
        personal: false,
        balance: 4781.65,
        freeBalance: 4781.65,
        compartments: [],
      })
      expect(reconciliationsApi.findBalance).toHaveBeenCalledWith('w-1')

      const before = calls().length
      vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
        pageOf([{ ...wallets[0], currentBalance: 4794.05 }] as never[]),
      )
      const form = { informedBalance: 4794.05, shownBalance: 4781.65, reason: 'Centavos' }
      dialog.vm.$emit('reconcile', dialog.props('wallet'), form)
      await flushPromises()

      expect(reconciliationsApi.reconcile).toHaveBeenCalledWith('w-1', form)
      expect(toast.success).toHaveBeenCalledWith('Carteira conciliada', {
        description: 'Ajuste de crédito de 12,40 em Conta corrente. Não entra no resultado.',
        duration: 4000,
      })
      expect(dialog.props('wallet')).toBeNull()
      expect(calls().length).toBe(before + 1)
      expect(wrapper.find('[data-slot="balance"]').text()).toMatch(/R\$\s4\.794,05/)
    })

    it.each([
      ['a wallet', {}],
      ['a wallet with compartments', { compartmentCount: 1, totalBalance: 4781.65 }],
    ])('hides the balance of %s that could not be read again', async (_, extra) => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 12.4 },
      } as never)
      const { wrapper } = await render('/statement?wallet=w-1', entries, [
        { ...wallets[0], ...extra },
      ])
      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))

      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 4794.05,
        shownBalance: 4781.65,
        reason: 'x',
      })
      await flushPromises()

      expect(wrapper.find('[data-slot="balance"]').text()).not.toMatch(/4\.781,65/)
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeDefined()
    })

    it('reads the wallets again on the next search after they could not be read', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 12.4 },
      } as never)
      const { wrapper } = await render('/statement?wallet=w-1')
      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))
      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 4794.05,
        shownBalance: 4781.65,
        reason: 'x',
      })
      await flushPromises()
      vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
        pageOf([{ ...wallets[0], currentBalance: 4794.05 }] as never[]),
      )

      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()

      expect(wrapper.find('[data-slot="balance"]').text()).toMatch(/R\$\s4\.794,05/)
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeUndefined()
    })

    it.each([
      ['page-changed', { currentPage: 1, pageSize: 25 }],
      ['table-sorted', { sortField: 'value', sortOrder: 'asc' }],
    ])('reads the wallets again on %s after they could not be read', async (event, payload) => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 12.4 },
      } as never)
      const { wrapper } = await render('/statement?wallet=w-1')
      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))
      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 4794.05,
        shownBalance: 4781.65,
        reason: 'x',
      })
      await flushPromises()
      vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
        pageOf([{ ...wallets[0], currentBalance: 4794.05 }] as never[]),
      )

      wrapper.getComponent(ItemsTable).vm.$emit(event, payload)
      await flushPromises()

      expect(wrapper.find('[data-slot="balance"]').text()).toMatch(/R\$\s4\.794,05/)
    })

    it('shows the skeleton, not a dash, while the balance is read again', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockResolvedValue({
        reconciliation: { difference: 12.4 },
      } as never)
      const { wrapper } = await render('/statement?wallet=w-1')
      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      vi.mocked(walletBalancesApi.findAll).mockReturnValue(new Promise(() => {}))

      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 4794.05,
        shownBalance: 4781.65,
        reason: 'x',
      })
      await flushPromises()

      const balance = wrapper.find('[data-slot="balance"]')
      expect(balance.find('[data-slot="balance-loading"]').exists()).toBe(true)
      expect(balance.find('[data-slot="summary-value"]').text()).toBe('')
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeUndefined()
    })

    it('shows the skeleton while the wallets are being read for the first time', async () => {
      serve()
      vi.mocked(walletBalancesApi.findAll).mockReturnValue(new Promise(() => {}))
      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        undefined,
        extraRoutes,
      )

      expect(wrapper.find('[data-slot="balance-loading"]').exists()).toBe(true)
    })

    it('shows the balance as soon as the wallets are read, whatever the periods do', async () => {
      serve()
      vi.mocked(financialPeriodsApi.findAll).mockReturnValue(new Promise(() => {}))
      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        '/statement?wallet=w-1',
        extraRoutes,
      )

      expect(wrapper.find('[data-slot="balance-loading"]').exists()).toBe(false)
    })

    it.each([
      ['are slow', () => new Promise<never>(() => {})],
      ['fail before the wallets answer', () => Promise.reject(problem(500))],
    ])('shows the default wallet balance when the periods %s', async (_, periods) => {
      serve()
      const wallets = vi.mocked(walletBalancesApi.findAll).getMockImplementation()!
      const late = deferred<void>()
      vi.mocked(walletBalancesApi.findAll).mockImplementation((query) =>
        late.promise.then(() => wallets(query)),
      )
      vi.mocked(financialPeriodsApi.findAll).mockImplementation(periods)
      const { wrapper } = await mountView(
        StatementView,
        'statement',
        {},
        {},
        '/statement',
        extraRoutes,
      )

      late.resolve()
      await flushPromises()

      expect(wrapper.find('[data-slot="balance-loading"]').exists()).toBe(false)
      expect(wrapper.find('[data-slot="balance"]').text()).toContain('R$')
      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeUndefined()
    })

    it('keeps the dialog open and shows the error when the reconciliation fails', async () => {
      vi.mocked(reconciliationsApi.reconcile).mockRejectedValue(
        problem(400, { error: 'reconciliation-without-difference' }),
      )
      const { wrapper } = await render('/statement?wallet=w-1')

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      const dialog = wrapper.getComponent(ReconcileDialog)
      dialog.vm.$emit('reconcile', dialog.props('wallet'), {
        informedBalance: 4781.65,
        shownBalance: 4781.65,
        reason: 'x',
      })
      await flushPromises()

      expect(dialog.props('wallet')).not.toBeNull()
      expect(dialog.props('messages').join(' ')).toContain('Não há o que conciliar')
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    })

    it('closes the dialog without reconciling', async () => {
      const { wrapper } = await render('/statement?wallet=w-1')

      await buttonWithText(wrapper, 'Conciliar').trigger('click')
      await flushPromises()
      wrapper.getComponent(ReconcileDialog).vm.$emit('close')
      await flushPromises()

      expect(wrapper.getComponent(ReconcileDialog).props('wallet')).toBeNull()
    })

    it('does not offer to reconcile an inactive wallet', async () => {
      const { wrapper } = await render('/statement?wallet=w-2')

      expect(buttonWithText(wrapper, 'Conciliar').attributes('disabled')).toBeDefined()
      expect(wrapper.text()).toContain('Poupança antiga, Banco Alfa (inativa)')
    })
  })
})

describe('StatementView reached again through its menu link', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it.each(['/statement', '/statement?wallet=w-2&status=CREDIT'])(
    'reopens the default wallet and reads it again coming from %s',
    async (location) => {
      const { wrapper, router } = await render(location)
      await settle()
      vi.mocked(walletEntriesApi.findStatement).mockClear()
      vi.mocked(walletEntriesApi.findSummary).mockClear()

      await router.push('/statement')
      await settle()

      expect(wrapper.getComponent(ContextSelect).props('modelValue')).toBe('w-1')
      expect(router.currentRoute.value.query).toEqual({ wallet: 'w-1' })
      expect(walletEntriesApi.findStatement).toHaveBeenCalledTimes(1)
      expect(walletEntriesApi.findStatement).toHaveBeenCalledWith('w-1', expect.anything())
      expect(walletEntriesApi.findSummary).toHaveBeenCalledTimes(1)
    },
  )
})
