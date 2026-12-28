import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { importsApi } from '@/api/imports'
import { walletBalancesApi } from '@/api/walletBalances'
import BarFilter from '@/components/listing/BarFilter.vue'
import {
  barFilterButton,
  buttonWithText,
  chooseBarOption,
  mountView,
  pageOf,
  propsOf,
  problem,
  settle,
} from '@/test/crud'
import type {
  CardListView,
  FinancialPeriodListView,
  ImportCounts,
  ImportListView,
  ImportQuery,
  WalletBalanceView,
} from '@/types'
import ImportListScreen from '@/views/financial/imports/ImportListView.vue'

vi.mock('@/api/imports')
vi.mock('@/api/financialLookups')
vi.mock('@/api/walletBalances')
vi.mock('@/api/financialPeriods')

const period = { id: 'p-11', name: 'Novembro de 2026', status: 'OPEN', expired: false }
const visa = { id: 'c-1', name: 'Visa Platinum', lastFourDigits: '4821' }
const checking = { id: 'w-1', name: 'Conta corrente' }

function entry(overrides: Partial<ImportListView>): ImportListView {
  return {
    id: 'i-1',
    fileName: 'fatura-visa-novembro.ofx',
    target: 'CARD',
    card: visa,
    financialPeriod: period,
    status: 'READY',
    lines: 16,
    pending: 4,
    createdOn: '2026-11-26T09:02:00',
    ...overrides,
  } as ImportListView
}

const items = [
  entry({}),
  entry({ id: 'i-2', status: 'PROCESSING', lines: 0, pending: 0 }),
  entry({ id: 'i-3', status: 'FAILED', lines: 0, pending: 0, error: 'invalid-ofx-file' }),
  entry({
    id: 'i-4',
    status: 'SAVED',
    lines: 8,
    pending: 0,
    target: 'WALLET',
    card: undefined,
    wallet: checking,
  }),
  entry({ id: 'i-5', status: 'READY', lines: 3, pending: 0 }),
]

const counts: ImportCounts = { processing: 1, ready: 2, failed: 1, saved: 1, undone: 0, total: 5 }
const EMPTY_COUNTS: ImportCounts = {
  processing: 0,
  ready: 0,
  failed: 0,
  saved: 0,
  undone: 0,
  total: 0,
}

const periods = [
  period,
  { id: 'p-9', name: 'Setembro de 2026', status: 'CLOSED', expired: false },
] as FinancialPeriodListView[]

const wallets = [
  { id: 'w-1', name: 'Conta corrente', type: 'BANK_ACCOUNT', bank: 'Banco Alfa' },
  { id: 'w-2', name: 'Carteira física', type: 'PERSONAL' },
] as WalletBalanceView[]

function serve(content = items, total = content.length, totals = counts) {
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(periods))
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(pageOf([visa] as CardListView[]))
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf(wallets))
  vi.mocked(importsApi.findAll).mockResolvedValue(pageOf(content, total))
  vi.mocked(importsApi.counts).mockResolvedValue(totals)
}

function lastQuery(): ImportQuery {
  return vi.mocked(importsApi.findAll).mock.calls.slice(-1)[0]![0]
}

async function render(location?: string, content = items, total = content.length, totals = counts) {
  serve(content, total, totals)
  return mountView(ImportListScreen, 'imports', {}, {}, location)
}

describe('ImportListView', () => {
  it('asks for the periods from the newest to the oldest', async () => {
    await render()

    expect(financialPeriodsApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'startingAt,desc' }),
    )
  })

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('opens on the ready imports, with only filters in one bar and no search or tabs', async () => {
    const { wrapper, router } = await render()

    expect(wrapper.find('h1').text()).toBe('Importações')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'Arquivos OFX da fatura e do extrato, conferidos antes de salvar.',
    )
    expect(lastQuery()).toMatchObject({
      statuses: ['READY'],
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
    expect(router.currentRoute.value.query).toEqual({})
    expect(
      wrapper.findAll('button[data-slot="bar-filter"]').map((button) => button.text()),
    ).toEqual(['PeríodoTodos', 'DestinoTodos', 'SituaçãoProntas'])
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Situação"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="filter-card"]').exists()).toBe(true)
  })

  it('gives the status filter the count of every status and the ready ones marked', async () => {
    const { wrapper } = await render()

    await barFilterButton(wrapper, 'Situação').trigger('click')
    await flushPromises()

    const options = [...document.body.querySelectorAll('[data-slot="bar-filter-option"]')]
    expect(options.map((option) => option.textContent?.replace(/\s+/g, ''))).toEqual([
      'Todas',
      'Prontas2',
      'Processando1',
      'Comerro1',
      'Salvas1',
      'Desfeitas0',
    ])
    expect(options.map((option) => option.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
      'false',
      'false',
      'false',
    ])
  })

  it('shows the file, the destination, the period, the lines, the date and the status', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Arquivo',
      'Destino',
      'Período',
      'Linhas',
      'Enviada em',
      'Situação',
    ])
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(5)
    expect(rows[0]!.findAll('td').map((cell) => cell.text())).toEqual([
      'fatura-visa-novembro.ofx',
      'Visa Platinum ••4821',
      'Novembro de 2026',
      '16 · 4 a resolver',
      '26/11/2026 09:02',
      'Pronta',
    ])
    expect(rows[1]!.find('td:nth-child(4)').text()).toBe('—')
    expect(rows[1]!.text()).toContain('Processando')
    expect(rows[2]!.find('td:nth-child(4)').text()).toBe('—')
    expect(rows[3]!.find('td:nth-child(2)').text()).toBe('Conta corrente')
    expect(rows[3]!.find('td:nth-child(4)').text()).toBe('8')
    expect(rows[4]!.find('td:nth-child(4)').text()).toBe('3')
    expect(rows.map((row) => row.attributes('data-state'))).toEqual([
      'selected',
      undefined,
      'selected',
      undefined,
      'selected',
    ])
    expect(wrapper.text()).toContain('1–5 de 5 importações')
  })

  it('has the create button in the header', async () => {
    const { wrapper, router } = await render()

    expect(
      wrapper
        .find('[data-slot="page-actions"]')
        .findAll('button')
        .map((button) => button.text()),
    ).toEqual(['Criar'])

    await buttonWithText(wrapper, 'Criar').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('imports.create')
  })

  it('opens with the state of the URL, which stays there', async () => {
    const location =
      '/imports?status=SAVED&destination=wallet:w-1&period=p-9&filter=extrato&sort=name,asc'

    const { router } = await render(location)

    expect(lastQuery()).toEqual({
      filter: 'extrato',
      statuses: ['SAVED'],
      card: undefined,
      wallet: 'w-1',
      financialPeriod: 'p-9',
      page: 0,
      size: 25,
      sort: 'name,asc',
    })
    expect(router.currentRoute.value.fullPath).toBe(location)
  })

  it('keeps an old link with a single status working', async () => {
    const { wrapper, router } = await render('/imports?status=SAVED')

    expect(lastQuery().statuses).toEqual(['SAVED'])
    expect(barFilterButton(wrapper, 'Situação').text()).toBe('SituaçãoSalvas')
    expect(router.currentRoute.value.fullPath).toBe('/imports?status=SAVED')
  })

  it('opens with several statuses of the URL and keeps them there', async () => {
    const { wrapper, router } = await render('/imports?status=FAILED,READY')

    expect(lastQuery().statuses).toEqual(['READY', 'FAILED'])
    expect(barFilterButton(wrapper, 'Situação').text()).toBe('SituaçãoProntas, Com erro')
    expect(router.currentRoute.value.query.status).toBe('READY,FAILED')
  })

  it('offers the active cards and the wallets that have a statement as the destination', async () => {
    const { wrapper } = await render()
    const [period_, destination] = wrapper.findAllComponents(BarFilter)

    expect(propsOf(destination!).options).toEqual([
      { value: 'card:c-1', label: 'Visa Platinum ••4821' },
      { value: 'wallet:w-1', label: 'Conta corrente, Banco Alfa' },
    ])
    expect(propsOf(period_!).options).toEqual([
      { value: 'p-11', label: 'Novembro de 2026' },
      { value: 'p-9', label: 'Setembro de 2026 · encerrado' },
    ])
    expect(propsOf(period_!).searchPlaceholder).toBe('Buscar período')
    expect(propsOf(destination!).searchPlaceholder).toBe('Buscar carteira ou cartão')
    expect(propsOf(period_!).allLabel).toBe('Todos')
  })

  it('reloads with the period and the destination and writes them in the URL', async () => {
    const { wrapper, router } = await render()

    await chooseBarOption(wrapper, 'Destino', 'Visa Platinum')
    expect(lastQuery().card).toBe('c-1')
    expect(router.currentRoute.value.query.destination).toBe('card:c-1')

    await chooseBarOption(wrapper, 'Período', 'Setembro de 2026')
    expect(lastQuery().financialPeriod).toBe('p-9')
    expect(router.currentRoute.value.query.period).toBe('p-9')
    expect(barFilterButton(wrapper, 'Destino').attributes('data-applied')).toBe('true')
  })

  it('adds a status to the ready ones at once and writes both in the URL', async () => {
    const { wrapper, router } = await render()

    await chooseBarOption(wrapper, 'Situação', 'Com erro')

    expect(lastQuery().statuses).toEqual(['READY', 'FAILED'])
    expect(router.currentRoute.value.query.status).toBe('READY,FAILED')
    expect(barFilterButton(wrapper, 'Situação').text()).toBe('SituaçãoProntas, Com erro')
    expect(barFilterButton(wrapper, 'Situação').attributes('aria-expanded')).toBe('true')
  })

  it('shows all of them when none is checked, with status=ALL, and the ready ones again by unchecking the rest', async () => {
    const { wrapper, router } = await render()

    await chooseBarOption(wrapper, 'Situação', 'Prontas')
    expect(lastQuery().statuses).toBeUndefined()
    expect(router.currentRoute.value.query.status).toBe('ALL')
    expect(barFilterButton(wrapper, 'Situação').text()).toBe('SituaçãoTodas')
    expect(barFilterButton(wrapper, 'Situação').attributes('data-applied')).toBe('true')

    await chooseBarOption(wrapper, 'Situação', 'Prontas')
    expect(lastQuery().statuses).toEqual(['READY'])
    expect(router.currentRoute.value.query.status).toBeUndefined()
  })

  it('clears the filters and the text left in the URL, going back to the ready ones', async () => {
    const { wrapper, router } = await render(
      '/imports?destination=card:c-1&period=p-9&status=SAVED&filter=visa',
    )
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()

    await buttonWithText(wrapper, 'Limpar').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({
      filter: undefined,
      card: undefined,
      financialPeriod: undefined,
      statuses: ['READY'],
    })
    expect(router.currentRoute.value.query).toEqual({})
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('turns Limpar on with a status other than the ready ones', async () => {
    const { wrapper } = await render('/imports?status=ALL')

    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()
  })

  it('sorts, goes to the next page and opens the detail from the row', async () => {
    const { wrapper, router } = await render(undefined, items, 40)

    await buttonWithText(wrapper, 'Arquivo').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('name,asc')

    await buttonWithText(wrapper, 'Período').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('period,asc')

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
    await flushPromises()
    expect(lastQuery()).toMatchObject({ page: 1, size: 25 })

    await wrapper.findAll('tbody tr')[0]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('imports.detail')
    expect(router.currentRoute.value.params.id).toBe('i-1')
  })

  it('shows the empty state of an empty list and goes to the form from it', async () => {
    const { wrapper, router } = await render(undefined, [], 0, EMPTY_COUNTS)
    const empty = wrapper.find('[data-state="empty"]')

    expect(empty.text()).toContain('Nenhuma importação ainda')
    expect(empty.text()).toContain('Envie o OFX da fatura de um cartão ou do extrato de uma conta.')

    await empty.find('button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('imports.create')
  })

  it('names the empty tab, without talking about filters, when imports exist elsewhere', async () => {
    const { wrapper, router } = await render(undefined, [])

    expect(wrapper.find('[data-state="empty"]').exists()).toBe(false)
    const noResult = wrapper.find('[data-state="no-result"]')
    expect(noResult.text()).toContain('Nenhuma importação pronta')
    expect(noResult.text()).toContain('Ver todas')
    expect(noResult.text()).not.toContain('filtros')
    expect(noResult.text()).not.toContain('Limpar')
    expect(noResult.text()).not.toContain('Nenhuma importação ainda')
    expect(noResult.text()).not.toContain('Criar')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('gives every single status its own empty message and sees all from the button', async () => {
    const { wrapper, router } = await render(undefined, [])
    const messages = {
      PROCESSING: 'Nenhuma importação em processamento',
      FAILED: 'Nenhuma importação com erro',
      SAVED: 'Nenhuma importação salva',
      UNDONE: 'Nenhuma importação desfeita',
    }
    const statusFilter = wrapper.findAllComponents(BarFilter)[2]!

    for (const [status, message] of Object.entries(messages)) {
      statusFilter.vm.$emit('update:modelValue', [status])
      await flushPromises()
      expect(wrapper.find('[data-state="no-result"]').text()).toContain(message)
    }

    await buttonWithText(wrapper, 'Ver todas').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({ filter: undefined, statuses: undefined })
    expect(router.currentRoute.value.query).toEqual({ status: 'ALL' })
    expect(wrapper.find('[data-state="no-result"]').text()).toContain(
      'Nenhuma importação com esses filtros',
    )
  })

  it('talks about filters, not about one status, when several are checked or none', async () => {
    const { wrapper } = await render('/imports?status=READY,FAILED', [])

    const noResult = wrapper.find('[data-state="no-result"]')
    expect(noResult.text()).toContain('Nenhuma importação com esses filtros')
    expect(noResult.text()).toContain('Limpar filtros')
    expect(noResult.text()).not.toContain('Ver todas')

    wrapper.findAllComponents(BarFilter)[2]!.vm.$emit('update:modelValue', [])
    await flushPromises()

    expect(wrapper.find('[data-state="no-result"]').text()).toContain('Limpar filtros')
  })

  it('keeps the filter message when a filter narrows the empty tab', async () => {
    const { wrapper } = await render('/imports?period=p-11', [])
    const noResult = wrapper.find('[data-state="no-result"]')

    expect(noResult.text()).toContain('Nenhuma importação com esses filtros')
    expect(noResult.text()).toContain('Limpar filtros')
    expect(noResult.text()).not.toContain('Nenhuma importação pronta')
  })

  it('names the empty choice of the status in the feminine', async () => {
    const { wrapper } = await render('/imports?status=ALL')

    expect(barFilterButton(wrapper, 'Situação').text()).toBe('SituaçãoTodas')
  })

  it('says there is no result for a search or for the filters, and clears them', async () => {
    const { wrapper } = await render('/imports?filter=zzz', [])
    const withQuery = wrapper.find('[data-state="no-result"]')

    expect(withQuery.text()).toContain('Nenhuma importação encontrada para “zzz”')

    await withQuery.find('button').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({ filter: undefined, statuses: undefined })

    vi.mocked(importsApi.findAll).mockResolvedValue(pageOf([]))
    wrapper.findAllComponents(BarFilter)[2]!.vm.$emit('update:modelValue', ['SAVED'])
    await flushPromises()

    expect(wrapper.find('[data-state="no-result"]').text()).toContain('Nenhuma importação salva')
  })

  it('shows the error state and retries', async () => {
    serve()
    vi.mocked(importsApi.findAll).mockRejectedValue(problem(500))
    const { wrapper } = await mountView(ImportListScreen, 'imports')
    const error = wrapper.find('[data-state="error"]')

    expect(error.text()).toContain('Não foi possível carregar as importações')

    vi.mocked(importsApi.findAll).mockResolvedValue(pageOf(items))
    await error.find('button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
  })

  it('shows the server error when the options cannot be loaded', async () => {
    serve()
    vi.mocked(financialCardsApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(ImportListScreen, 'imports')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
  })

  it('leaves the counts out when they cannot be read', async () => {
    serve()
    vi.mocked(importsApi.counts).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(ImportListScreen, 'imports')
    await flushPromises()
    await barFilterButton(wrapper, 'Situação').trigger('click')
    await flushPromises()

    expect(document.body.querySelector('[data-slot="bar-filter-option"]')).not.toBeNull()
    expect(document.body.querySelector('[data-slot="bar-filter-count"]')).toBeNull()
  })

  describe('the counts of the statuses', () => {
    async function opened(location?: string) {
      const rendered = await render(location, items, 40)
      await settle()
      vi.mocked(importsApi.findAll).mockClear()
      vi.mocked(importsApi.counts).mockClear()
      return rendered
    }

    it('asks for them once when the list opens, without waiting for the listing', async () => {
      serve()
      vi.mocked(importsApi.findAll).mockReturnValue(new Promise(() => undefined))

      await mountView(ImportListScreen, 'imports')
      await settle()

      expect(importsApi.counts).toHaveBeenCalledTimes(1)
      expect(importsApi.findAll).toHaveBeenCalledTimes(1)
    })

    it('does not ask for them again when another status is checked', async () => {
      const { wrapper } = await opened()

      await chooseBarOption(wrapper, 'Situação', 'Com erro')
      await settle()

      expect(importsApi.findAll).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ statuses: ['READY', 'FAILED'] }),
      )
      expect(importsApi.counts).not.toHaveBeenCalled()
    })

    it.each([
      ['sorting', 'Arquivo', { sort: 'name,asc' }],
      ['turning the page', '2', { page: 1 }],
    ])('does not ask for them again when %s', async (_, button, query) => {
      const { wrapper } = await opened()

      await buttonWithText(wrapper, button).trigger('click')
      await settle()

      expect(importsApi.findAll).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(query))
      expect(importsApi.counts).not.toHaveBeenCalled()
    })

    it('asks for them once when a filter changes', async () => {
      const { wrapper } = await opened()

      await chooseBarOption(wrapper, 'Destino', 'Visa Platinum')
      await settle()

      expect(importsApi.findAll).toHaveBeenCalledTimes(1)
      expect(importsApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ card: 'c-1' }),
      )
    })

    it('asks for them once when the URL changes from outside', async () => {
      const { router } = await opened('/imports?period=p-11')

      await router.push('/imports?period=p-9')
      await settle()

      expect(importsApi.findAll).toHaveBeenCalledTimes(1)
      expect(importsApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ financialPeriod: 'p-9' }),
      )
    })

    it('keeps them on the filter when the table is sorted before its listing arrives', async () => {
      const { wrapper } = await opened()
      vi.mocked(importsApi.findAll).mockReturnValueOnce(new Promise(() => undefined))

      await chooseBarOption(wrapper, 'Destino', 'Visa Platinum')
      await settle()
      await buttonWithText(wrapper, 'Arquivo').trigger('click')
      await settle()

      expect(importsApi.counts).toHaveBeenLastCalledWith(expect.objectContaining({ card: 'c-1' }))
    })
  })

  it('asks for the list and the counts without waiting for the filter options', async () => {
    vi.mocked(financialPeriodsApi.findAll).mockReturnValueOnce(new Promise(() => {}))

    await render()

    expect(importsApi.findAll).toHaveBeenCalledTimes(1)
    expect(importsApi.counts).toHaveBeenCalledTimes(1)
    expect(financialCardsApi.findAll).toHaveBeenCalledTimes(1)
    expect(walletBalancesApi.findAll).toHaveBeenCalledTimes(1)
  })
})
