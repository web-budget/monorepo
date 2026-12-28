import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { transfersApi } from '@/api/transfers'
import { walletBalancesApi } from '@/api/walletBalances'
import BarFilter from '@/components/listing/BarFilter.vue'
import GiveBackDialog from '@/components/transfers/GiveBackDialog.vue'
import {
  barFilterButton,
  buttonWithText,
  chooseBarOption,
  mountView,
  pageOf,
  propsOf,
  problem,
  useCompactViewport,
} from '@/test/crud'
import type { TransferQuery, TransferView, WalletBalanceView } from '@/types'
import TransferListView from '@/views/financial/transfers/TransferListView.vue'

vi.mock('@/api/transfers')
vi.mock('@/api/walletBalances')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const wallets = [
  { id: 'w-1', name: 'Conta corrente' },
  { id: 'w-2', name: 'Poupança', bank: 'Banco Beta' },
]

const base: TransferView = {
  id: 't-1',
  createdOn: '2026-11-20T14:02:00',
  value: 500,
  description: 'Aluguel',
  fromWallet: wallets[0]!,
  toWallet: wallets[1]!,
  returnOf: null,
  returnedBy: null,
  returnable: true,
}

const transfers: TransferView[] = [
  base,
  {
    ...base,
    id: 't-2',
    description: null,
    returnable: false,
    returnedBy: { id: 't-3', createdOn: '2026-11-21T10:00:00' },
  },
  {
    ...base,
    id: 't-3',
    returnable: false,
    returnOf: { id: 't-2', createdOn: '2026-11-19T10:00:00' },
  },
]

const COUNT_OF_THE_COPY = 6

function serve(content = transfers, total = content.length) {
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf(wallets as never[]))
  vi.mocked(walletBalancesApi.findById).mockResolvedValue({
    currentBalance: 100,
  } as WalletBalanceView)
  vi.mocked(transfersApi.findAll).mockImplementation((query) =>
    Promise.resolve(
      query.size === 1 ? pageOf<TransferView>([], COUNT_OF_THE_COPY) : pageOf(content, total),
    ),
  )
}

function calls() {
  return vi.mocked(transfersApi.findAll).mock.calls.filter(([query]) => query.size !== 1)
}

function countCalls() {
  return vi.mocked(transfersApi.findAll).mock.calls.filter(([query]) => query.size === 1)
}

function lastQuery(): TransferQuery {
  return calls().slice(-1)[0]![0]
}

function wait(milliseconds: number) {
  return new Promise((done) => setTimeout(done, milliseconds))
}

function sheetField(label: string) {
  return document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
}

async function typeInSheet(label: string, text: string) {
  const input = sheetField(label)
  input.value = text
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

function sheetButton(prefix: string) {
  return [
    ...document.body.querySelectorAll<HTMLButtonElement>(
      '[data-slot="advanced-filters-sheet"] button',
    ),
  ].find((button) => button.textContent?.trim().startsWith(prefix))!
}

async function openSheet(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  await buttonWithText(wrapper, 'Filtros avançados').trigger('click')
  await flushPromises()
}

function chipTexts(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  return wrapper.findAll('[data-slot="filter-chip"]').map((chip) => chip.text())
}

async function render(location?: string, content = transfers, total = content.length) {
  serve(content, total)
  return mountView(TransferListView, 'transfers', {}, {}, location)
}

describe('TransferListView', () => {
  it('opens a transfer by a link, within reach of the keyboard', async () => {
    const { wrapper } = await render()

    const link = wrapper.find('tbody tr a')

    expect(link.attributes('href')).toBe(`/transfers/${transfers[0]!.id}/detail`)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  afterEach(() => {
    useCompactViewport(false)
  })

  it('shows both wallets in the title of the compact card on a small screen', async () => {
    useCompactViewport(true)

    const { wrapper } = await render()

    const card = wrapper.find('[data-layout="compact"]')
    expect(card.text()).toContain('Conta corrente → Poupança')
    expect(card.text()).toContain('Aluguel')
  })

  it('lists the transfers with the wallets, the value, the note and the situation', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Transferências')
    expect(lastQuery()).toEqual({
      filter: undefined,
      origin: undefined,
      destination: undefined,
      from: undefined,
      to: undefined,
      minValue: undefined,
      maxValue: undefined,
      page: 0,
      size: 25,
      sort: 'createdOn,desc',
    })
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('20/11/2026')
    expect(rows[0]!.text()).toContain('14:02')
    expect(rows[0]!.text()).toContain('Conta corrente')
    expect(rows[0]!.text()).toContain('Poupança')
    expect(rows[0]!.text()).toContain('500,00')
    expect(rows[0]!.text()).not.toContain('R$')
    expect(rows[0]!.text()).toContain('Aluguel')
    expect(rows[1]!.text()).toContain('Devolvida')
    expect(rows[1]!.text()).toContain('—')
    expect(rows[0]!.text()).toContain('Devolver')
    expect(rows[1]!.text()).not.toContain('Devolver')
    expect(rows[2]!.text()).toContain('Devolução de 19/11')
  })

  it('has the search, Origem, Destino, Filtros avançados and Limpar in one bar, with no tabs', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('input[type="search"]').attributes('placeholder')).toBe('Observação')
    expect(
      wrapper.findAll('button[data-slot="bar-filter"]').map((button) => button.text()),
    ).toEqual(['OrigemTodas', 'DestinoTodas'])
    const order = [
      wrapper.find('form[role="search"]').element,
      barFilterButton(wrapper, 'Origem').element,
      barFilterButton(wrapper, 'Destino').element,
      buttonWithText(wrapper, 'Filtros avançados').element,
      buttonWithText(wrapper, 'Limpar').element,
    ]
    order.slice(1).forEach((element, index) => {
      expect(
        Boolean(order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true)
    })
    expect(wrapper.find('[aria-pressed]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="filters"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('opens with the state of the URL, which stays there', async () => {
    const location =
      '/transfers?origin=w-1&destination=w-2&minValue=100&maxValue=500.5&from=2026-11-01&to=2026-11-30&filter=aluguel&sort=value,asc'

    const { wrapper, router } = await render(location)

    expect(lastQuery()).toEqual({
      filter: 'aluguel',
      origin: 'w-1',
      destination: 'w-2',
      minValue: 100,
      maxValue: 500.5,
      from: '2026-11-01',
      to: '2026-11-30',
      page: 0,
      size: 25,
      sort: 'value,asc',
    })
    expect(router.currentRoute.value.fullPath).toBe(location)
    expect(barFilterButton(wrapper, 'Origem').text()).toBe('OrigemConta corrente')
    expect(barFilterButton(wrapper, 'Destino').text()).toBe('DestinoPoupança, Banco Beta')
  })

  it('drops a value of the URL that is not a number', async () => {
    const { router } = await render('/transfers?minValue=abc&maxValue=20')

    expect(lastQuery()).toMatchObject({ minValue: undefined, maxValue: 20 })
    expect(router.currentRoute.value.query).toEqual({ maxValue: '20' })
  })

  it('offers the wallets with their bank in both wallet filters, with a search', async () => {
    const { wrapper } = await render()

    const [origin, destination] = wrapper.findAllComponents(BarFilter)
    for (const filter of [origin!, destination!]) {
      expect(propsOf(filter).options).toEqual([
        { value: 'w-1', label: 'Conta corrente' },
        { value: 'w-2', label: 'Poupança, Banco Beta' },
      ])
      expect(propsOf(filter).searchPlaceholder).toBe('Buscar carteira')
      expect(propsOf(filter).allLabel).toBe('Todas')
    }
  })

  it('reloads with the origin and the destination and writes them in the URL', async () => {
    const { wrapper, router } = await render()

    await chooseBarOption(wrapper, 'Origem', 'Poupança')
    expect(lastQuery()).toMatchObject({ origin: 'w-2', destination: undefined })
    expect(router.currentRoute.value.query.origin).toBe('w-2')

    await chooseBarOption(wrapper, 'Destino', 'Conta corrente')
    expect(lastQuery()).toMatchObject({ origin: 'w-2', destination: 'w-1', page: 0 })
    expect(barFilterButton(wrapper, 'Destino').attributes('data-applied')).toBe('true')
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()
  })

  it('clears the search, the wallets, the value and the date with Limpar', async () => {
    const { wrapper, router } = await render(
      '/transfers?origin=w-1&destination=w-2&minValue=100&from=2026-11-01&filter=aluguel',
    )
    expect(chipTexts(wrapper)).toHaveLength(2)

    await buttonWithText(wrapper, 'Limpar').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({
      filter: undefined,
      origin: undefined,
      destination: undefined,
      minValue: undefined,
      from: undefined,
    })
    expect(router.currentRoute.value.query).toEqual({})
    expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('turns Limpar on with only a filter of the drawer', async () => {
    const { wrapper } = await render('/transfers?to=2026-11-30')

    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()
  })

  describe('advanced filters', () => {
    it('opens the drawer with Valor and Data, and the total of the table in the main button', async () => {
      const { wrapper } = await render()

      await openSheet(wrapper)

      const sheet = document.body.querySelector('[data-slot="advanced-filters-sheet"]')!
      expect(sheet.textContent).toContain('Valor')
      expect(sheet.textContent).toContain('Data')
      expect(
        [...sheet.querySelectorAll('input')].map((input) => input.getAttribute('aria-label')),
      ).toEqual(['Mínimo', 'Máximo', 'De', 'Até'])
      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 3 transferências')
    })

    it('says transferência in the singular', async () => {
      const { wrapper } = await render(undefined, [base])

      await openSheet(wrapper)

      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 1 transferência')
    })

    it('recounts with the search and the wallets of the bar plus the copy, without changing the table', async () => {
      const { wrapper } = await render('/transfers?origin=w-1&filter=aluguel')
      await openSheet(wrapper)
      const loads = calls().length

      await typeInSheet('Mínimo', '10000')
      await wait(300)
      await flushPromises()

      expect(countCalls().slice(-1)[0]![0]).toMatchObject({
        filter: 'aluguel',
        origin: 'w-1',
        minValue: 100,
        page: 0,
        size: 1,
      })
      expect(sheetButton('Ver').textContent?.trim()).toBe('Ver 6 transferências')
      expect(calls()).toHaveLength(loads)
      expect(wrapper.findAll('[data-slot="filter-chip"]')).toHaveLength(0)
    })

    it('applies only with the main button: the table, the URL, the tag and the badge', async () => {
      const { wrapper, router } = await render()
      await openSheet(wrapper)
      await typeInSheet('Mínimo', '10000')
      await typeInSheet('Máximo', '50000')
      await wait(300)

      sheetButton('Ver').click()
      await flushPromises()

      expect(lastQuery()).toMatchObject({ minValue: 100, maxValue: 500, page: 0 })
      expect(router.currentRoute.value.query).toEqual({ minValue: '100', maxValue: '500' })
      expect(chipTexts(wrapper)).toEqual(['Valor: R$ 100,00 a R$ 500,00'])
      expect(document.body.querySelector('[data-slot="advanced-filters-sheet"]')).toBeNull()
      expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('1')
    })

    it('applies a date range and keeps the value when only the date changes', async () => {
      const { wrapper } = await render('/transfers?minValue=100')
      await openSheet(wrapper)
      expect(sheetField('Mínimo').value).toBe('R$ 100,00')

      await typeInSheet('De', '01/11/2026')
      sheetField('De').dispatchEvent(new Event('blur'))
      await typeInSheet('Até', '30/11/2026')
      sheetField('Até').dispatchEvent(new Event('blur'))
      await flushPromises()
      sheetButton('Ver').click()
      await flushPromises()

      expect(lastQuery()).toMatchObject({ minValue: 100, from: '2026-11-01', to: '2026-11-30' })
      expect(chipTexts(wrapper)).toEqual([
        'Valor: a partir de R$ 100,00',
        'Data: 01/11 a 30/11/2026',
      ])
      expect(wrapper.get('[data-slot="advanced-filters-count"]').text()).toBe('2')
    })

    it('writes one end of a range alone, from the URL', async () => {
      const { wrapper } = await render('/transfers?maxValue=500&from=2025-12-15&to=2026-01-10')

      expect(chipTexts(wrapper)).toEqual(['Valor: até R$ 500,00', 'Data: 15/12/2025 a 10/01/2026'])
    })

    it('discards the copy when the drawer is closed without the main button', async () => {
      const { wrapper } = await render()
      await openSheet(wrapper)
      await typeInSheet('Mínimo', '10000')
      const loads = calls().length

      document.body
        .querySelector<HTMLElement>('[data-slot="advanced-filters-sheet"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()

      expect(document.body.querySelector('[data-slot="advanced-filters-sheet"]')).toBeNull()
      expect(calls()).toHaveLength(loads)
      expect(chipTexts(wrapper)).toEqual([])
      await openSheet(wrapper)
      expect(sheetField('Mínimo').value).toBe('')
    })

    it('clears only the fields of the drawer with the Limpar of the drawer', async () => {
      const { wrapper } = await render('/transfers?origin=w-1&minValue=100&from=2026-11-01')
      await openSheet(wrapper)

      sheetButton('Limpar').click()
      await flushPromises()
      expect(sheetField('Mínimo').value).toBe('')
      expect(sheetField('De').value).toBe('')
      expect(sheetButton('Limpar').disabled).toBe(true)
      sheetButton('Ver').click()
      await flushPromises()

      expect(lastQuery()).toMatchObject({
        origin: 'w-1',
        minValue: undefined,
        from: undefined,
      })
      expect(chipTexts(wrapper)).toEqual([])
    })

    it('opens the drawer from the text of a tag, with what is applied', async () => {
      const { wrapper } = await render('/transfers?minValue=100')

      await wrapper.get('[data-slot="filter-chip"] button').trigger('click')
      await flushPromises()

      expect(sheetField('Mínimo').value).toBe('R$ 100,00')
    })

    it('removes only its own filter with the X of a tag, at once', async () => {
      const { wrapper, router } = await render(
        '/transfers?minValue=100&maxValue=300&from=2026-11-01',
      )

      await wrapper.get('button[aria-label="Remover o filtro Valor"]').trigger('click')
      await flushPromises()

      expect(lastQuery()).toMatchObject({
        minValue: undefined,
        maxValue: undefined,
        from: '2026-11-01',
      })
      expect(router.currentRoute.value.query).toEqual({ from: '2026-11-01' })
      expect(chipTexts(wrapper)).toEqual(['Data: a partir de 01/11/2026'])

      await wrapper.get('button[aria-label="Remover o filtro Data"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-slot="filter-chip"]').exists()).toBe(false)
    })

    it('counts only the filters of the drawer in the badge, not the wallets', async () => {
      const { wrapper } = await render('/transfers?origin=w-1&destination=w-2')

      expect(wrapper.find('[data-slot="advanced-filters-count"]').exists()).toBe(false)
    })

    it('opens from the bottom, with a square button and Limpar after the tags, on a phone', async () => {
      useCompactViewport(true)
      const { wrapper } = await render('/transfers?minValue=100')

      const button = wrapper.get('button[aria-label="Filtros avançados (1 aplicado)"]')
      expect(button.classes()).toContain('size-10')
      const row = wrapper.get('[data-slot="filter-chips-row"]')
      expect(row.text()).toContain('Valor')
      expect(row.text()).toContain('Limpar')

      await button.trigger('click')
      await flushPromises()
      expect(
        document.body.querySelector('[data-slot="advanced-filters-sheet"]')!.className,
      ).toContain('slide-in-from-bottom')
    })
  })

  it('sorts, searches and clears the search', async () => {
    const { wrapper } = await render()

    await buttonWithText(wrapper, 'Valor (R$)').trigger('click')
    await flushPromises()
    expect(lastQuery().sort).toBe('value,asc')

    await wrapper.find('input').setValue('aluguel')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(lastQuery()).toMatchObject({ filter: 'aluguel', page: 0 })

    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
    await flushPromises()
    expect(lastQuery().filter).toBeUndefined()
  })

  it('goes to the next page', async () => {
    const { wrapper } = await render(undefined, transfers, 40)

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({ page: 1, size: 25 })
  })

  it('shows the empty state and goes to the form from it', async () => {
    const { wrapper, router } = await render(undefined, [])

    expect(wrapper.find('[data-state="empty"]').text()).toContain('Nenhuma transferência ainda')
    expect(wrapper.find('[data-state="empty"]').text()).toContain(
      'Transferir dinheiro entre duas carteiras.',
    )
    await wrapper.find('[data-state="empty"] button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('transfers.create')
  })

  it('says nothing matched the filters and clears them all', async () => {
    const { wrapper, router } = await render('/transfers?origin=w-1&minValue=100&filter=a', [])

    expect(wrapper.find('[data-state="no-result"]').exists()).toBe(true)
    await wrapper.find('[data-state="no-result"] button').trigger('click')
    await flushPromises()

    expect(lastQuery()).toMatchObject({
      filter: undefined,
      origin: undefined,
      minValue: undefined,
    })
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('shows the error state and retries', async () => {
    serve()
    vi.mocked(transfersApi.findAll).mockRejectedValue(problem(500))
    const { wrapper } = await mountView(TransferListView, 'transfers')
    expect(wrapper.find('[data-state="error"]').exists()).toBe(true)

    vi.mocked(transfersApi.findAll).mockResolvedValue(pageOf(transfers))
    await wrapper.find('[data-state="error"] button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-state="error"]').exists()).toBe(false)
  })

  it('shows the server error when the wallets cannot be loaded', async () => {
    serve()
    vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(TransferListView, 'transfers')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
  })

  it('goes to the form from the header button', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Criar').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('transfers.create')
  })

  it('opens the detail of a transfer from the row', async () => {
    const { wrapper, router } = await render()

    await wrapper.find('tbody tr').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('transfers.detail')
  })

  it('closes the give back dialog without giving back', async () => {
    const { wrapper } = await render()

    await buttonWithText(wrapper, 'Devolver').trigger('click')
    wrapper.getComponent(GiveBackDialog).vm.$emit('close')
    await flushPromises()

    expect(wrapper.getComponent(GiveBackDialog).props('transfer')).toBeNull()
    expect(transfersApi.giveBack).not.toHaveBeenCalled()
  })

  it('gives a transfer back from the row', async () => {
    vi.mocked(transfersApi.giveBack).mockResolvedValue('t-9')
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Devolver').trigger('click')
    const dialog = wrapper.getComponent(GiveBackDialog)
    expect(dialog.props('transfer')).toMatchObject({ id: 't-1' })
    dialog.vm.$emit('confirm', dialog.props('transfer'))
    await flushPromises()

    expect(transfersApi.giveBack).toHaveBeenCalledWith('t-1')
    expect(router.currentRoute.value.params.id).toBe('t-9')
    expect(dialog.props('transfer')).toBeNull()
  })
})
