import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { recurringMovementsApi } from '@/api/recurringMovements'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import {
  buttonWithText,
  chooseBarOption,
  expectLimparToDefault,
  expectStandardBar,
  chooseRowAction,
  mountView,
  pageOf,
  problem,
  settle,
  stateOf,
} from '@/test/crud'
import type { RecurringMovementView } from '@/types'
import RecurringMovementListView from '@/views/financial/recurring/RecurringMovementListView.vue'

vi.mock('@/api/recurringMovements')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const rent = {
  id: 'r-1',
  name: 'Aluguel',
  type: 'EXPENSE',
  valueKind: 'FIXED',
  value: 1200,
  suggestedValue: 1200,
  installments: null,
  firstInstallment: 1,
  launchedInstallments: 4,
  nextInstallment: 5,
  finished: false,
  ended: false,
  autoLaunch: true,
  active: true,
} as RecurringMovementView

const phone = {
  id: 'r-2',
  name: 'Celular novo',
  type: 'EXPENSE',
  valueKind: 'FIXED',
  value: 250,
  suggestedValue: 250,
  installments: 12,
  firstInstallment: 1,
  launchedInstallments: 3,
  nextInstallment: 4,
  finished: false,
  ended: false,
  autoLaunch: false,
  active: true,
} as RecurringMovementView

const energy = {
  id: 'r-3',
  name: 'Energia',
  type: 'EXPENSE',
  valueKind: 'VARIABLE',
  value: 180,
  suggestedValue: 210,
  firstInstallment: 1,
  nextInstallment: 1,
  finished: false,
  ended: true,
  autoLaunch: false,
  active: false,
} as RecurringMovementView

const counts = { active: 4, finished: 1, total: 5 }

function serve(content = [rent, phone, energy], total = content.length) {
  vi.mocked(recurringMovementsApi.findAll).mockResolvedValue(pageOf(content, total))
  vi.mocked(recurringMovementsApi.counts).mockResolvedValue(counts)
}

function listingCalls() {
  return vi.mocked(recurringMovementsApi.findAll).mock.calls.map(([query]) => query)
}

async function render(location?: string) {
  serve()
  return mountView(RecurringMovementListView, 'recurring-movements', {}, {}, location)
}

describe('RecurringMovementListView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('introduces the page and counts the tabs', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Recorrentes')
    expect(wrapper.find('[data-slot="page-description"]').text()).toBe(
      'Modelos que lançam movimentos e compras a cada período.',
    )
    expect(wrapper.find('[data-slot="page-actions"]').text()).toBe('Lançar em loteCriar')
    expect(wrapper.find('a[href="/financial/recurring-movements/launch"]').exists()).toBe(true)
    expect(wrapper.find('input').attributes('placeholder')).toBe(
      'Nome, centro de custo ou classificação',
    )
    expect(wrapper.findAll('[aria-pressed]').map((button) => button.text())).toEqual([
      'Ativos 4',
      'Encerrados 1',
      'Todos 5',
    ])
  })

  it('loads the ones that did not end, by name', async () => {
    await render()

    expect(listingCalls()[0]).toEqual(expect.objectContaining({ ended: false, sort: 'name,asc' }))
  })

  it('keeps the tabs, the type, the search and Limpar in one card, in that order', async () => {
    const { wrapper } = await render()

    const card = wrapper.find('[data-slot="filter-card"]')
    const order = [
      card.find('[role="group"]'),
      card.find('[data-slot="bar-filter"]'),
      card.find('input[type="search"]'),
      buttonWithText(wrapper, 'Limpar'),
    ]
    order.slice(1).forEach((part, index) => {
      const follows = order[index]!.element.compareDocumentPosition(part.element)
      expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
    expect(card.findAll('[aria-pressed]')).toHaveLength(3)
    expect(card.find('[data-slot="bar-filter"]').text()).toBe('TipoTodos')
    expect(card.find('label').exists()).toBe(false)
    expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  })

  it('counts the tabs for the search and the type, not for the whole list', async () => {
    const { wrapper } = await render()

    await wrapper.find('input').setValue('cel')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(recurringMovementsApi.counts).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: 'cel' }),
    )
  })

  it('says how many were found with the noun of the footer', async () => {
    const { wrapper } = await render()

    expect(wrapper.text()).toContain('1–3 de 3 recorrentes')
  })

  it('shows the value, the kind, the installments, the launch and the situation of each one', async () => {
    const { wrapper } = await render()

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('Aluguel')
    expect(rows[0]!.text()).toContain('1.200,00')
    expect(rows[0]!.text()).not.toMatch(/[−+-]s?1.200/)
    expect(rows[0]!.text()).not.toContain('R$')
    expect(rows[0]!.text()).toContain('Fixo')
    expect(rows[0]!.text()).toContain('Indeterminado')
    expect(rows[0]!.text()).toContain('Automático')
    expect(rows[0]!.text()).toContain('Ativo')
    expect(rows[0]!.find('a').attributes('href')).toBe('/recurring-movements/r-1/detail')
    expect(rows[1]!.text()).toContain('3/12')
    expect(rows[1]!.text()).toContain('Manual')
    expect(rows[2]!.text()).toContain('último')
    expect(rows[2]!.text()).toContain('210,00')
    expect(rows[2]!.text()).not.toMatch(/[−+-]s?210/)
    expect(rows[2]!.text()).toContain('Variável')
    expect(rows[2]!.text()).toContain('Encerrado')
  })

  it('colors the value by the type and never signs it', async () => {
    serve([rent, { ...rent, id: 'r-4', type: 'INCOME' }])
    const { wrapper } = await mountView(RecurringMovementListView, 'recurring-movements')

    const [expense, income] = wrapper.findAll('tbody tr [data-slot="currency"]')
    expect(expense!.text()).toBe('1.200,00')
    expect(expense!.attributes('data-direction')).toBe('expense')
    expect(expense!.classes()).toContain('text-expense')
    expect(income!.text()).toBe('1.200,00')
    expect(income!.attributes('data-direction')).toBe('income')
    expect(income!.classes()).toContain('text-income')
  })

  it('searches with Enter, changes the tab and sorts by name and value', async () => {
    const { wrapper } = await render()

    await wrapper.find('input').setValue('cel')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ filter: 'cel', page: 0 }))

    await buttonWithText(wrapper, 'Encerrados').trigger('click')
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ ended: true }))

    await buttonWithText(wrapper, 'Todos').trigger('click')
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ ended: undefined }))

    await buttonWithText(wrapper, 'Valor (R$)').trigger('click')
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ sort: 'value,asc' }))

    await buttonWithText(wrapper, 'Tipo de valor').trigger('click')
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ sort: 'valueKind,asc' }))
  })

  it('filters by type, keeps it in the URL and clears it', async () => {
    const { wrapper, router } = await render()

    await wrapper.find('[data-slot="bar-filter"]').trigger('click')
    await flushPromises()
    const income = [
      ...document.body.querySelectorAll<HTMLElement>('[data-slot="bar-filter-option"]'),
    ].find((option) => option.textContent?.trim() === 'Receitas')
    income!.click()
    await settle()

    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ type: 'INCOME' }))
    expect(router.currentRoute.value.query.type).toBe('INCOME')

    await buttonWithText(wrapper, 'Limpar').trigger('click')
    await settle()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ type: undefined }))
    expect(router.currentRoute.value.query.type).toBeUndefined()
  })

  it('ignores a type that does not exist in the URL', async () => {
    await render('/recurring-movements?type=BOGUS')

    expect(listingCalls()[0]).toEqual(expect.objectContaining({ type: undefined }))
  })

  it('opens the form, the edit form and the detail', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Criar').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('recurring-movements.create')

    await chooseRowAction(wrapper, 1, 'Editar')
    expect(router.currentRoute.value.name).toBe('recurring-movements.update')
    expect(router.currentRoute.value.params.id).toBe('r-2')

    await chooseRowAction(wrapper, 0, 'Detalhes')
    expect(router.currentRoute.value.name).toBe('recurring-movements.detail')
    expect(router.currentRoute.value.params.id).toBe('r-1')
  })

  it('offers the readjustment only for the fixed ones', async () => {
    const { wrapper } = await render()

    await wrapper
      .findAll('button[aria-label="Mais ações"]')[2]!
      .trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(
      [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(['Detalhes', 'Editar', 'Excluir'])
  })

  it('does not take the focus from the field when Cancelar is pressed in the readjust dialog', async () => {
    const { wrapper } = await render()
    await chooseRowAction(wrapper, 0, 'Reajustar valor')
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    const cancel = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Cancelar',
    )!
    cancel.dispatchEvent(press)

    expect(press.defaultPrevented).toBe(true)
  })

  it('readjusts a fixed one and reloads', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.readjust).mockResolvedValue(rent)

    await chooseRowAction(wrapper, 0, 'Reajustar valor')
    expect(document.body.textContent).toContain('Reajustar “Aluguel”')
    expect(document.body.textContent).toContain('Vale a partir do próximo lançamento.')
    const value = document.body.querySelector<HTMLInputElement>('input[name="value"]')!
    value.value = '130000'
    value.dispatchEvent(new Event('input', { bubbles: true }))
    const reason = document.body.querySelector<HTMLInputElement>('input[name="reason"]')!
    reason.value = 'IPCA'
    reason.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    document
      .querySelector('[role="dialog"] form')!
      .dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()

    expect(recurringMovementsApi.readjust).toHaveBeenCalledWith('r-1', {
      value: 1300,
      reason: 'IPCA',
    })
    expect(toast.success).toHaveBeenCalledWith('Valor reajustado', {
      description: 'Vale a partir do próximo lançamento.',
      duration: 4000,
    })
    expect(listingCalls()).toHaveLength(2)
  })

  it('keeps the readjust dialog open with the error inside it, and clears it on reopening', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.readjust).mockRejectedValue(problem(400))

    await chooseRowAction(wrapper, 0, 'Reajustar valor')
    const value = document.body.querySelector<HTMLInputElement>('input[name="value"]')!
    value.value = '130000'
    value.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    const dialog = document.body.querySelector('[role="dialog"]')!
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()

    expect(document.body.querySelector('[role="dialog"] [data-slot="server-error"]')).not.toBeNull()
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()

    ;[...dialog.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Cancelar')!
      .click()
    await flushPromises()
    await chooseRowAction(wrapper, 0, 'Reajustar valor')
    expect(document.body.querySelector('[role="dialog"] [data-slot="server-error"]')).toBeNull()
  })

  it('removes one after confirmation', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.remove).mockResolvedValue(undefined)
    vi.mocked(recurringMovementsApi.counts).mockClear()
    vi.mocked(recurringMovementsApi.findAll).mockResolvedValue(pageOf([phone, energy]))
    const dialog = useConfirmDialog()

    await chooseRowAction(wrapper, 0, 'Excluir')
    expect(dialog.state.options.title).toBe('Excluir “Aluguel”?')
    dialog.accept()
    await flushPromises()

    expect(recurringMovementsApi.remove).toHaveBeenCalledWith('r-1')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(recurringMovementsApi.counts).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('Recorrente excluído', {
      description: '“Aluguel” saiu da lista.',
      duration: 4000,
    })
  })

  it('tells to deactivate when the recurring movement already has launches', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.remove).mockRejectedValue(
      problem(400, { error: 'recurring-movement-with-launches' }),
    )
    const dialog = useConfirmDialog()

    await chooseRowAction(wrapper, 0, 'Excluir')
    dialog.accept()
    await settle()

    expect(wrapper.find('[role="alert"]').text()).toContain('Desative-o para parar de lançar.')
    expect(toast.error).not.toHaveBeenCalled()
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
  })

  it('invites to create the first one, shows no result and the load error', async () => {
    vi.mocked(recurringMovementsApi.findAll).mockResolvedValue(pageOf([], 0))
    vi.mocked(recurringMovementsApi.counts).mockResolvedValue({ active: 0, finished: 0, total: 0 })
    const { wrapper, router } = await mountView(RecurringMovementListView, 'recurring-movements')
    expect(stateOf(wrapper)).toBe('empty')
    expect(wrapper.text()).toContain('Nenhum recorrente ainda')
    expect(wrapper.text()).toContain('Crie o primeiro recorrente.')
    await wrapper.find('[data-state="empty"] button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('recurring-movements.create')

    vi.mocked(recurringMovementsApi.counts).mockResolvedValue({ active: 5, finished: 0, total: 5 })
    const searched = await mountView(RecurringMovementListView, 'recurring-movements')
    await searched.wrapper.find('input').setValue('zzz')
    await searched.wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(stateOf(searched.wrapper)).toBe('no-result')
    expect(searched.wrapper.text()).toContain('Nenhum recorrente com esses filtros')
    expect(searched.wrapper.text()).toContain('Mude os filtros ou limpe a busca.')
    await buttonWithText(searched.wrapper, 'Limpar filtros').trigger('click')
    await flushPromises()
    expect((searched.wrapper.find('input').element as HTMLInputElement).value).toBe('')
    await searched.wrapper.find('input').setValue('abc')
    await searched.wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
    await flushPromises()
    expect(listingCalls().slice(-1)[0]).toEqual(expect.objectContaining({ filter: undefined }))

    vi.mocked(recurringMovementsApi.findAll).mockRejectedValue(problem(500))
    const failed = await mountView(RecurringMovementListView, 'recurring-movements')
    expect(stateOf(failed.wrapper)).toBe('error')
    expect(failed.wrapper.text()).toContain('Não foi possível carregar os recorrentes')
    expect(failed.wrapper.text()).toContain(
      'O servidor não respondeu. Seus filtros continuam na URL.',
    )
    const calls = vi.mocked(recurringMovementsApi.findAll).mock.calls.length
    await buttonWithText(failed.wrapper, 'Tentar de novo').trigger('click')
    await flushPromises()
    expect(vi.mocked(recurringMovementsApi.findAll).mock.calls.length).toBeGreaterThan(calls)
  })

  it('closes the readjustment dialog with Escape', async () => {
    const { wrapper } = await render()

    await chooseRowAction(wrapper, 0, 'Reajustar valor')
    document
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('shows the standard bar in a card, with the noun in the footer, the default sort and one Situação header', async () => {
    const { wrapper } = await render()

    expectStandardBar(wrapper, ['Ativos', 'Encerrados', 'Todos'])
    expect(wrapper.text()).toMatch(/de \d+ recorrentes/)
    expect(wrapper.findAll('th').filter((header) => header.text() === 'Situação')).toHaveLength(1)
    const sorted = wrapper.findAll('th[aria-sort="ascending"]')
    expect(sorted.map((header) => header.text())).toEqual(['Nome'])
    expect(wrapper.findAll('thead svg')).toHaveLength(1)
  })

  it('goes back to the default with Limpar, searching once and cleaning the URL', async () => {
    const { wrapper, router } = await render()

    const query = await expectLimparToDefault(
      wrapper,
      router,
      vi.mocked(recurringMovementsApi.findAll),
      {
        other: 'Todos',
        initial: 'Ativos',
      },
    )
    expect(query.sort).toBe('name,asc')
  })

  describe('the counts of the tabs', () => {
    async function opened() {
      const rendered = await render()
      await settle()
      vi.mocked(recurringMovementsApi.findAll).mockClear()
      vi.mocked(recurringMovementsApi.counts).mockClear()
      return rendered
    }

    it('asks for them once when the type changes, and not again on another tab', async () => {
      const { wrapper } = await opened()

      await chooseBarOption(wrapper, 'Tipo', 'Receita')
      await settle()
      expect(recurringMovementsApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ type: 'INCOME' }),
      )
      vi.mocked(recurringMovementsApi.findAll).mockClear()
      await buttonWithText(wrapper, 'Todos').trigger('click')
      await settle()

      expect(recurringMovementsApi.findAll).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ended: undefined, type: 'INCOME' }),
      )
      expect(recurringMovementsApi.counts).toHaveBeenCalledTimes(1)
    })
  })
})
