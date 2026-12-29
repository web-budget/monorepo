import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { movementsApi } from '@/api/movements'
import { flushPromises } from '@vue/test-utils'
import { toast } from 'vue-sonner'
import { mountView, problem } from '@/test/crud'
import { deferred } from '@/test/deferred'
import DeletePeriodDialog from '@/components/periods/DeletePeriodDialog.vue'
import { usePeriodDashboardStore } from '@/stores/periodDashboard'
import type { FinancialPeriodView } from '@/types'
import FinancialPeriodDetailView from '@/views/financial/periods/FinancialPeriodDetailView.vue'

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

const period: FinancialPeriodView = {
  id: 'p-1',
  name: 'January',
  startingAt: '2026-01-01',
  endingAt: '2026-01-31',
  status: 'OPEN',
  expired: false,
  reopenable: false,
  latest: true,
  revenuesGoal: 5000,
  expensesGoal: null,
}

const result = {
  revenues: 3000,
  expenses: 3500,
  result: -500,
  toPay: 0,
  overdueExpenses: 0,
  paidOnCard: 0,
  recorded: false,
}

function serveMovementTotals() {
  vi.mocked(movementsApi.findAll).mockImplementation((query) => {
    const total = query.statuses?.[0] === 'OPEN' ? 4 : query.statuses?.[0] === 'PAID' ? 3 : 7
    return Promise.resolve({
      content: [],
      page: { size: 1, number: 0, totalElements: total, totalPages: total },
    })
  })
}

async function render(view: FinancialPeriodView = period) {
  vi.mocked(financialPeriodsApi.findById).mockResolvedValue(view)
  vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
  serveMovementTotals()
  return mountView(FinancialPeriodDetailView, 'financial-periods', { id: 'p-1' }, {}, undefined, [
    { path: '/financial/movements', component: { template: '<div />' } },
    { path: '/financial/imports', component: { template: '<div />' } },
  ])
}

function serveNoMovements() {
  vi.mocked(movementsApi.findAll).mockResolvedValue({
    content: [],
    page: { size: 1, number: 0, totalElements: 0, totalPages: 0 },
  })
}

function deleteButton(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  return wrapper
    .find('[data-slot="detail-footer"]')
    .findAll('button')
    .find((button) => button.text().startsWith('Excluir'))
}

function dialogButton(label: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (button) => button.textContent?.trim() === label,
  )!
}

describe('FinancialPeriodDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows zero, without warnings, for the goals the server omits', async () => {
    const warn = vi.spyOn(console, 'warn')
    const { wrapper } = await render({
      ...period,
      revenuesGoal: undefined,
      expensesGoal: undefined,
    })

    const goals = wrapper
      .findAll('[data-slot="currency"]')
      .filter((value) => /^R\$\s0,00$/.test(value.text()))
    expect(goals).toHaveLength(2)
    expect(warn).not.toHaveBeenCalled()
  })

  it('shows the period with its status next to the title, then identification, result and movements', async () => {
    const { wrapper } = await render()

    expect(financialPeriodsApi.findById).toHaveBeenCalledWith('p-1')
    expect(wrapper.find('h1').text()).toBe('January')
    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Aberto',
    )
    expect(financialPeriodsApi.findResult).toHaveBeenCalledWith('p-1')
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      'Identificação',
      'Resultado provisório',
      'Movimentos',
    ])
    expect(wrapper.text()).toContain('01/01/2026')
    expect(wrapper.text()).toContain('31/01/2026')
    expect(wrapper.text()).toContain('5.000,00')
    expect(wrapper.text()).toMatch(/R\$\s0,00/)
    expect(wrapper.text()).toContain('3.000,00')
    expect(wrapper.text()).toContain('3.500,00')
    expect(wrapper.text()).toMatch(/−R\$\s500,00/)
    expect(wrapper.text()).not.toContain('+')
  })

  it('shows a positive result without sign', async () => {
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue({ ...period, status: 'CLOSED' })
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue({ ...result, result: 500 })
    serveMovementTotals()
    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.text()).toMatch(/Resultado\s*R\$\s500,00/)
    expect(wrapper.text()).not.toMatch(/[+−]R\$/)
  })

  it('counts the launched, open and paid movements', async () => {
    const { wrapper } = await render()

    expect(movementsApi.findAll).toHaveBeenCalledTimes(3)
    const text = wrapper.text()
    expect(text).toMatch(/Lançados\s*7/)
    expect(text).toMatch(/Em aberto\s*4/)
    expect(text).toMatch(/Pagos\s*3/)
  })

  it('offers to see the movements of the period in the footer', async () => {
    const { wrapper } = await render()

    const link = wrapper.find('[data-slot="detail-footer"] a')
    expect(link.text()).toBe('Ver movimentos')
    expect(link.attributes('href')).toBe('/financial/movements?period=p-1')
  })

  it('offers to close an open period from the footer', async () => {
    const { wrapper, router } = await render()
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)

    const footer = wrapper.find('[data-slot="detail-footer"]')
    expect(footer.findAll('a, button').map((item) => item.text())).toEqual([
      'Ver movimentos',
      'Fechar período',
      'Excluir',
    ])
    await footer.findAll('button')[0]!.trigger('click')

    expect(push).toHaveBeenCalledWith({ name: 'closing', query: { period: 'p-1' } })
  })

  it('offers no closing and no reopening on a closed period that cannot be reopened', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED' })

    expect(
      wrapper
        .find('[data-slot="detail-footer"]')
        .findAll('a, button')
        .map((item) => item.text()),
    ).toEqual(['Ver movimentos'])
  })

  it('reopens the last closed period after confirming, tells it and reloads the period', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED', reopenable: true })
    vi.mocked(financialPeriodsApi.reopen).mockResolvedValue(undefined)
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue({ ...period, status: 'OPEN' })

    await wrapper
      .find('[data-slot="detail-footer"]')
      .findAll('button')
      .find((button) => button.text() === 'Reabrir')!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Reabrir January?')
    expect(document.body.textContent).toContain('Só o último período encerrado pode ser reaberto.')
    expect(document.body.textContent).toContain('Apaga o resultado do período.')
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent?.trim() === 'Reabrir período')!
      .click()
    await flushPromises()
    await flushPromises()

    expect(financialPeriodsApi.reopen).toHaveBeenCalledWith('p-1')
    expect(toast.success).toHaveBeenCalledWith('January reaberto', {
      description: 'O resultado saiu da tabela e o período voltou a aceitar lançamentos.',
      duration: 4000,
    })
    expect(financialPeriodsApi.findById).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Aberto',
    )
  })

  it('shows the error and the way back when the reload after reopening fails', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED', reopenable: true })
    vi.mocked(financialPeriodsApi.reopen).mockResolvedValue(undefined)
    vi.mocked(financialPeriodsApi.findById).mockRejectedValue(problem(404))

    await wrapper
      .find('[data-slot="detail-footer"]')
      .findAll('button')
      .find((button) => button.text() === 'Reabrir')!
      .trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent?.trim() === 'Reabrir período')!
      .click()
    await flushPromises()
    await flushPromises()

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'O recurso solicitado não existe',
    )
    expect(wrapper.find('a').text()).toBe('Voltar')
  })

  it('keeps the reopening dialog open and shows the refusal of the server', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED', reopenable: true })
    vi.mocked(financialPeriodsApi.reopen).mockRejectedValue(
      problem(409, { error: 'only-the-last-closed-period-can-be-reopened' }),
    )

    await wrapper
      .find('[data-slot="detail-footer"]')
      .findAll('button')
      .find((button) => button.text() === 'Reabrir')!
      .trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent?.trim() === 'Reabrir período')!
      .click()
    await flushPromises()
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(
      document.body.querySelector('[role="dialog"] [data-slot="server-error"]')?.textContent,
    ).toContain('Um erro inesperado aconteceu')
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent?.trim() === 'Cancelar')!
      .click()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await wrapper
      .find('[data-slot="detail-footer"]')
      .findAll('button')
      .find((button) => button.text() === 'Reabrir')!
      .trigger('click')
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"] [data-slot="server-error"]')).toBeNull()
  })

  it('shows the closed result and offers no edit or removal', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED' })

    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Encerrado',
    )
    expect(wrapper.findAll('h2').map((title) => title.text())).toContain('Resultado')
    expect(wrapper.find('[data-slot="page-actions"]').exists()).toBe(false)
  })

  it('shows the expired mark on an open period past its end', async () => {
    const { wrapper } = await render({ ...period, expired: true })

    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Aberto · expirado',
    )
  })

  it('shows the server error when the result cannot be loaded', async () => {
    vi.mocked(financialPeriodsApi.findResult).mockRejectedValue(problem(500))
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    serveMovementTotals()
    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      'Identificação',
      'Movimentos',
    ])
  })

  it('keeps the removal available when only the result fails', async () => {
    serveNoMovements()
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(deleteButton(wrapper)!.attributes('disabled')).toBeUndefined()
    expect(wrapper.findAll('[data-slot="server-error"] li')).toHaveLength(1)
  })

  it('keeps the result and blocks the removal when only the counts fail', async () => {
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    vi.mocked(movementsApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.findAll('h2').map((title) => title.text())).toContain('Resultado provisório')
    expect(deleteButton(wrapper)!.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('[data-slot="server-error"] li')).toHaveLength(1)
  })

  it('says it once when the result and the counts fail alike', async () => {
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockRejectedValue(problem(500))
    vi.mocked(movementsApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.findAll('[data-slot="server-error"] li')).toHaveLength(1)
  })

  it('shows no status while the period is loading', async () => {
    vi.mocked(financialPeriodsApi.findById).mockReturnValue(new Promise(() => undefined))
    vi.mocked(financialPeriodsApi.findResult).mockReturnValue(new Promise(() => undefined))
    serveMovementTotals()

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="detail-footer"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Encerrado')
  })

  it('keeps the skeleton when the result fails before the period arrives', async () => {
    vi.mocked(financialPeriodsApi.findById).mockReturnValue(new Promise(() => undefined))
    vi.mocked(financialPeriodsApi.findResult).mockRejectedValue(problem(500))
    serveMovementTotals()

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
  })

  it('shows the server error when the period cannot be loaded', async () => {
    vi.mocked(financialPeriodsApi.findById).mockRejectedValue(problem(404))
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    serveMovementTotals()

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-9',
    })

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'O recurso solicitado não existe',
    )
  })

  it('deletes the latest period without movements after the warning and goes to the listing', async () => {
    serveNoMovements()
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    vi.mocked(financialPeriodsApi.remove).mockResolvedValue(undefined)
    const { wrapper, router } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })
    const dashboard = usePeriodDashboardStore()
    dashboard.periods = [{ ...period, result: null }]

    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Excluir January?')
    expect(document.body.textContent).toContain(
      'As faturas sem compras e as importações deste período também serão excluídas.',
    )
    expect(financialPeriodsApi.remove).not.toHaveBeenCalled()

    dialogButton('Excluir').click()
    await flushPromises()

    expect(financialPeriodsApi.remove).toHaveBeenCalledWith('p-1')
    expect(toast.success).toHaveBeenCalledWith('Período financeiro excluído', {
      description: '“January” saiu da lista.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).toBe('financial-periods')
    expect(dashboard.periods).toEqual([])
  })

  it('leads to the movements of a period that has them, without offering to delete', async () => {
    const { wrapper, router } = await render()

    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain(
      'Este período tem 7 movimentos. Exclua-os antes de excluir o período.',
    )
    expect(dialogButton('Excluir')).toBeUndefined()

    dialogButton('Ver movimentos').click()
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/financial/movements?period=p-1')
    expect(financialPeriodsApi.remove).not.toHaveBeenCalled()
  })

  it('leads to the saved imports of the period before offering the removal', async () => {
    const { wrapper, router } = await render({ ...period, undoableImports: 2 })

    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain(
      'Este período tem 2 importações que ainda podem ser desfeitas.',
    )
    expect(dialogButton('Excluir')).toBeUndefined()

    dialogButton('Ver importações').click()
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/financial/imports?period=p-1&status=SAVED')
    expect(financialPeriodsApi.remove).not.toHaveBeenCalled()
  })

  it.each([
    ['financial-period-with-movements', 'O período tem movimentos.'],
    [
      'financial-period-not-latest',
      'Só o período mais recente pode ser excluído, para não deixar uma lacuna de datas.',
    ],
    ['financial-period-with-purchases', 'O período tem compras no cartão.'],
    ['financial-period-with-moved-launches', 'Um recorrente lançado neste período foi movido'],
    [
      'financial-period-with-undoable-imports',
      'O período tem importação que ainda pode ser desfeita.',
    ],
    ['financial-period-not-open', 'O período financeiro não está aberto'],
  ])('explains the refusal %s and offers only to close', async (code, message) => {
    serveNoMovements()
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    vi.mocked(financialPeriodsApi.remove).mockRejectedValue(problem(400, { error: code }))
    const { wrapper, router } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })
    const push = vi.spyOn(router, 'push')

    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    dialogButton('Excluir').click()
    await flushPromises()

    expect(
      document.body.querySelector('[role="dialog"] [data-slot="server-error"]')?.textContent,
    ).toContain(message)
    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(dialogButton('Excluir')).toBeUndefined()
    expect(dialogButton('Cancelar')).toBeUndefined()
    expect(document.body.querySelector('[role="dialog"]')!.textContent).not.toContain(
      'também serão excluídas',
    )

    dialogButton('Fechar').click()
    await flushPromises()
    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"] [data-slot="server-error"]')).toBeNull()
    expect(dialogButton('Excluir')).toBeDefined()
  })

  async function deleteWithLateAnswer() {
    const late = deferred<void>()
    vi.mocked(financialPeriodsApi.remove).mockReturnValue(late.promise)
    serveNoMovements()
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    const rendered = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })
    await deleteButton(rendered.wrapper)!.trigger('click')
    await flushPromises()
    dialogButton('Excluir').click()
    await flushPromises()
    return { ...rendered, late }
  }

  it('names the period on the page when the cancelled deletion is refused', async () => {
    const { wrapper, late } = await deleteWithLateAnswer()
    wrapper.getComponent(DeletePeriodDialog).vm.$emit('close')
    await flushPromises()

    late.reject(problem(400, { error: 'financial-period-with-movements' }))
    await flushPromises()

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'January: O período tem movimentos.',
    )
  })

  it.each([
    ['leaves for the list when the period deleted is still on the screen', false],
    ['only tells about a period deleted after the screen was left', true],
  ])('%s', async (_, left) => {
    const { wrapper, router, late } = await deleteWithLateAnswer()
    const push = vi.spyOn(router, 'push')
    const forget = vi.spyOn(usePeriodDashboardStore(), 'reset')
    if (left) {
      wrapper.unmount()
    }

    late.resolve()
    await flushPromises()

    expect(toast.success).toHaveBeenCalled()
    expect(push).toHaveBeenCalledTimes(left ? 0 : 1)
    expect(forget).toHaveBeenCalledTimes(left ? 0 : 1)
  })

  it.each([
    ['the server fails', 500, {}],
    ['the demonstration refuses it', 403, { error: 'demo_mode' }],
  ])('keeps offering to delete when %s', async (_, status, body) => {
    serveNoMovements()
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    vi.mocked(financialPeriodsApi.remove).mockRejectedValue(problem(status, body))
    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    await deleteButton(wrapper)!.trigger('click')
    await flushPromises()
    dialogButton('Excluir').click()
    await flushPromises()

    expect(dialogButton('Excluir')).toBeDefined()
    expect(dialogButton('Cancelar')).toBeDefined()
  })

  it('disables the removal of a period that is not the latest, saying why', async () => {
    const { wrapper } = await render({ ...period, latest: false })

    const button = deleteButton(wrapper)!
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.element.parentElement!.title).toBe('Só o período mais recente pode ser excluído')
    expect(button.text()).toContain('só o último')
  })

  it('gives no hint on the latest period', async () => {
    const { wrapper } = await render()

    const button = deleteButton(wrapper)!
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.element.parentElement!.hasAttribute('title')).toBe(false)
    expect(button.text()).toBe('Excluir')
  })

  it('offers no removal on a closed period', async () => {
    const { wrapper } = await render({ ...period, status: 'CLOSED' })

    expect(deleteButton(wrapper)).toBeUndefined()
  })

  it('waits for the movement counts before offering the removal', async () => {
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue(period)
    vi.mocked(financialPeriodsApi.findResult).mockResolvedValue(result)
    vi.mocked(movementsApi.findAll).mockReturnValue(new Promise(() => undefined))

    const { wrapper } = await mountView(FinancialPeriodDetailView, 'financial-periods', {
      id: 'p-1',
    })

    expect(deleteButton(wrapper)!.attributes('disabled')).toBeDefined()
  })
})
