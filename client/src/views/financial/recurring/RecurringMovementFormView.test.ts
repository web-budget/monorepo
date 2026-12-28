import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import {
  financialCardsApi,
  financialClassificationsApi,
  financialCostCentersApi,
} from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { recurringMovementsApi } from '@/api/recurringMovements'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { pickComboboxValue } from '@/test/combobox'
import { mountView, pageOf, problem, settle } from '@/test/crud'
import type {
  CardListView,
  ClassificationListView,
  CostCenterListView,
  RecurringMovementView,
} from '@/types'
import RecurringMovementFormView from '@/views/financial/recurring/RecurringMovementFormView.vue'

vi.mock('@/api/recurringMovements')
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

type Wrapper = Awaited<ReturnType<typeof mountView>>['wrapper']

const existing = {
  id: 'r-1',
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
  classification: { id: 'cl-1', name: 'Moradia', type: 'EXPENSE' },
  costCenter: { id: 'cc-1', name: 'Casa', fullName: 'Casa' },
  card: { id: 'k-1', name: 'Visa', lastFourDigits: '4821' },
} as RecurringMovementView

function field(wrapper: Wrapper, name: string) {
  return wrapper.find(`[name="${name}"]`)
}

function switches(wrapper: Wrapper) {
  return wrapper.findAll('button[role="switch"]')
}

function radio(wrapper: Wrapper, text: string) {
  const found = wrapper
    .findAll('button[role="radio"]')
    .find((candidate) => candidate.text().startsWith(text))
  if (!found) {
    throw new Error(`no radio ${text}`)
  }
  return found
}

function segment(wrapper: Wrapper, text: string) {
  return wrapper.findAll('button[aria-pressed]').find((candidate) => candidate.text() === text)!
}

function formItemOf(wrapper: Wrapper, name: string) {
  return wrapper
    .findAll('[data-slot="form-item"]')
    .find((item) => item.find(`[name="${name}"]`).exists())!
}

async function renderStartedAtFifth(installments: number | null) {
  serve()
  const startedAtFifth = { ...existing, installments, firstInstallment: 5 }
  vi.mocked(recurringMovementsApi.findById).mockResolvedValue(startedAtFifth)
  vi.mocked(recurringMovementsApi.update).mockResolvedValue(startedAtFifth)
  return mountView(RecurringMovementFormView, 'recurring-movements', { id: 'r-1' })
}

const belowStarting =
  'O número de parcelas não pode ser menor que a parcela atual do cadastro, que é 5.'

async function submit(wrapper: Wrapper) {
  await wrapper.find('form').trigger('submit')
  await settle()
}

function serve() {
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf([]))
  vi.mocked(financialCostCentersApi.findAll).mockResolvedValue(
    pageOf([{ id: 'cc-1', name: 'Casa', fullName: 'Casa' }] as CostCenterListView[]),
  )
  vi.mocked(financialClassificationsApi.findAll).mockResolvedValue(
    pageOf([
      { id: 'cl-1', name: 'Moradia', type: 'EXPENSE', active: true },
      { id: 'cl-2', name: 'Salário', type: 'INCOME', active: true },
    ] as ClassificationListView[]),
  )
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(
    pageOf([{ id: 'k-1', name: 'Visa', active: true, flag: null }] as CardListView[]),
  )
  vi.mocked(recurringMovementsApi.findById).mockResolvedValue(existing)
}

async function render(id?: string) {
  serve()
  return mountView(RecurringMovementFormView, 'recurring-movements', id ? { id } : {})
}

async function fillBasics(wrapper: Wrapper) {
  await field(wrapper, 'name').setValue('Celular novo')
  await field(wrapper, 'value').setValue('25000')
  pickComboboxValue(wrapper, 'costCenter', 'cc-1')
  pickComboboxValue(wrapper, 'classification', 'cl-1')
}

describe('RecurringMovementFormView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('shows the sections of a new recurring movement and asks for what is required', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Novo recorrente')
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      'Tipo',
      'Identificação',
      'Modalidade',
      'Repetição',
      'Lançamento',
    ])
    expect(wrapper.text()).toContain('Vence no último dia do período.')
    expect(wrapper.text()).not.toContain('Cartão sugerido')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Criar')
    expect(field(wrapper, 'name').attributes('placeholder')).toBe('Ex.: Videoflix')

    await submit(wrapper)

    expect(recurringMovementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Campo obrigatório')
  })

  it('opens as a fixed expense in twelve installments, launched automatically', async () => {
    const { wrapper } = await render()

    expect(segment(wrapper, 'Despesa').attributes('aria-pressed')).toBe('true')
    expect(radio(wrapper, 'Fixo').attributes('aria-checked')).toBe('true')
    expect(radio(wrapper, 'Variável').attributes('aria-checked')).toBe('false')
    expect(radio(wrapper, 'Número de parcelas').attributes('aria-checked')).toBe('true')
    expect((field(wrapper, 'installments').element as HTMLInputElement).value).toBe('12')
    expect((field(wrapper, 'firstInstallment').element as HTMLInputElement).value).toBe('1')
    expect(wrapper.text()).toContain('Começa a contar desta parcela.')
    expect(switches(wrapper)[0]!.attributes('aria-checked')).toBe('true')
  })

  it('creates an installment expense and stays on the cleared form', async () => {
    const { wrapper, router } = await render()
    vi.mocked(recurringMovementsApi.create).mockResolvedValue('r-9')
    await fillBasics(wrapper)
    await field(wrapper, 'installments').setValue('12')
    await field(wrapper, 'firstInstallment').setValue('3')

    await submit(wrapper)

    expect(recurringMovementsApi.create).toHaveBeenCalledWith({
      name: 'Celular novo',
      type: 'EXPENSE',
      valueKind: 'FIXED',
      value: 250,
      installments: 12,
      firstInstallment: 3,
      autoLaunch: true,
      classification: 'cl-1',
      costCenter: 'cc-1',
      card: null,
    })
    expect(toast.success).toHaveBeenCalledWith('Recorrente criado', {
      description: 'Entra sozinho no próximo período.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).not.toBe('recurring-movements.detail')
    expect((wrapper.find('[name="name"]').element as HTMLInputElement).value).toBe('')
  })

  it('creates one with no deadline and hides the installments', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.create).mockResolvedValue('r-9')
    await fillBasics(wrapper)

    await radio(wrapper, 'Prazo indeterminado').trigger('click')

    expect(radio(wrapper, 'Prazo indeterminado').attributes('aria-checked')).toBe('true')
    expect(field(wrapper, 'installments').exists()).toBe(false)
    expect(field(wrapper, 'firstInstallment').exists()).toBe(false)

    await submit(wrapper)

    expect(recurringMovementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ installments: null, firstInstallment: null }),
    )
  })

  it('creates one with no deadline after an invalid number of installments was typed', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.create).mockResolvedValue('r-9')
    await fillBasics(wrapper)
    await field(wrapper, 'installments').setValue('0')
    await field(wrapper, 'installments').trigger('blur')

    await radio(wrapper, 'Prazo indeterminado').trigger('click')
    await submit(wrapper)

    expect(recurringMovementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ installments: null, firstInstallment: null }),
    )
  })

  it('brings the default installments back when the deadline is shown again', async () => {
    const { wrapper } = await render()
    await field(wrapper, 'installments').setValue('3')
    await field(wrapper, 'firstInstallment').setValue('2')

    await radio(wrapper, 'Prazo indeterminado').trigger('click')
    await radio(wrapper, 'Número de parcelas').trigger('click')

    expect((field(wrapper, 'installments').element as HTMLInputElement).value).toBe('12')
    expect((field(wrapper, 'firstInstallment').element as HTMLInputElement).value).toBe('1')
  })

  it('shows twelve installments from the first one again after creating one with no deadline', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.create).mockResolvedValue('r-9')
    await fillBasics(wrapper)
    await radio(wrapper, 'Prazo indeterminado').trigger('click')
    await submit(wrapper)

    await radio(wrapper, 'Prazo indeterminado').trigger('click')
    await radio(wrapper, 'Número de parcelas').trigger('click')

    expect((field(wrapper, 'installments').element as HTMLInputElement).value).toBe('12')
    expect((field(wrapper, 'firstInstallment').element as HTMLInputElement).value).toBe('1')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('does not accept a current installment past the last one', async () => {
    const { wrapper } = await render()
    await fillBasics(wrapper)
    await field(wrapper, 'installments').setValue('3')
    await field(wrapper, 'firstInstallment').setValue('4')

    await submit(wrapper)

    expect(recurringMovementsApi.create).not.toHaveBeenCalled()
    expect(formItemOf(wrapper, 'firstInstallment').text()).toContain(
      'A parcela atual não pode passar do número de parcelas.',
    )
  })

  it('does not accept more than six hundred installments', async () => {
    const { wrapper } = await render()
    await fillBasics(wrapper)
    await field(wrapper, 'installments').setValue('601')

    await submit(wrapper)

    expect(recurringMovementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('O valor máximo é 600')
  })

  it('names the value as a suggestion for the variable one', async () => {
    const { wrapper } = await render()
    expect(wrapper.text()).not.toContain('Valor sugerido')

    await radio(wrapper, 'Variável').trigger('click')

    expect(radio(wrapper, 'Variável').attributes('aria-checked')).toBe('true')
    expect(wrapper.text()).toContain('Valor sugerido')
  })

  it('filters the classifications by type and gives the income its own example', async () => {
    const { wrapper } = await render()
    vi.mocked(recurringMovementsApi.create).mockResolvedValue('r-9')

    await segment(wrapper, 'Receita').trigger('click')
    await settle()

    expect(wrapper.text()).toContain('Classificação de receita')
    expect(field(wrapper, 'name').attributes('placeholder')).toBe('Ex.: Salário')

    await field(wrapper, 'name').setValue('Salário')
    await field(wrapper, 'value').setValue('500000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-1')
    pickComboboxValue(wrapper, 'classification', 'cl-2')
    await radio(wrapper, 'Prazo indeterminado').trigger('click')
    await submit(wrapper)

    expect(recurringMovementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INCOME', card: null, installments: null }),
    )
  })

  it('shows what the server refuses in the alert and keeps the form', async () => {
    const { wrapper, router } = await render()
    vi.mocked(recurringMovementsApi.create).mockRejectedValue(
      problem(400, { error: 'classification-type-mismatch' }),
    )
    await fillBasics(wrapper)

    await submit(wrapper)

    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(router.currentRoute.value.name).toBeUndefined()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('edits without the value, the type and the modality, and saves the situation', async () => {
    const { wrapper, router } = await render('r-1')
    vi.mocked(recurringMovementsApi.update).mockResolvedValue(existing)

    expect(wrapper.find('h1').text()).toBe('Editando recorrente')
    expect(wrapper.text()).toContain('Celular novo')
    expect(field(wrapper, 'value').exists()).toBe(false)
    expect(field(wrapper, 'firstInstallment').exists()).toBe(false)
    expect(radio(wrapper, 'Fixo').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Para mudar o valor, use Reajustar valor no detalhe.')
    expect(wrapper.text()).toContain('Inativar para parar de lançar')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Salvar')
    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('Celular novo')
    expect((field(wrapper, 'installments').element as HTMLInputElement).value).toBe('12')

    await switches(wrapper)[0]!.trigger('click')
    await field(wrapper, 'installments').setValue('24')
    await submit(wrapper)

    expect(recurringMovementsApi.update).toHaveBeenCalledWith('r-1', {
      name: 'Celular novo',
      active: false,
      installments: 24,
      autoLaunch: false,
      classification: 'cl-1',
      costCenter: 'cc-1',
      card: 'k-1',
    })
    expect(toast.success).toHaveBeenCalledWith('Alterações salvas', {
      description: '“Celular novo” foi atualizado.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).toBe('recurring-movements.detail')
  })

  it('opens a recurring movement with no deadline without pending changes', async () => {
    serve()
    vi.mocked(recurringMovementsApi.findById).mockResolvedValue({ ...existing, installments: null })
    const { wrapper, router } = await mountView(RecurringMovementFormView, 'recurring-movements', {
      id: 'r-1',
    })

    expect(radio(wrapper, 'Prazo indeterminado').attributes('aria-checked')).toBe('true')
    expect(wrapper.text()).not.toContain('Alterações não salvas')

    await router.push('/recurring-movements')
    await settle()

    expect(useConfirmDialog().state.open).toBe(false)
    expect(router.currentRoute.value.name).toBe('recurring-movements')
  })

  it('edits an income that has no deadline', async () => {
    serve()
    vi.mocked(recurringMovementsApi.findById).mockResolvedValue({
      ...existing,
      type: 'INCOME',
      installments: null,
      card: null,
      classification: { id: 'cl-2', name: 'Salário', type: 'INCOME' },
    })
    const { wrapper } = await mountView(RecurringMovementFormView, 'recurring-movements', {
      id: 'r-1',
    })

    expect(radio(wrapper, 'Prazo indeterminado').attributes('aria-checked')).toBe('true')
    expect(field(wrapper, 'installments').exists()).toBe(false)
    const buttons = wrapper
      .findAllComponents(SegmentedField)
      .find((component) => component.props('name') === 'type')!
      .findAll('button')
    expect(buttons.map((button) => button.text())).toEqual(['Despesa', 'Receita'])
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true'])
    expect(buttons.every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('opens a recurring the server sent without installments as no deadline and saves it so', async () => {
    serve()
    const withoutDeadline = { ...existing, card: null }
    delete withoutDeadline.installments
    vi.mocked(recurringMovementsApi.findById).mockResolvedValue(withoutDeadline)
    vi.mocked(recurringMovementsApi.update).mockResolvedValue(withoutDeadline)
    const { wrapper } = await mountView(RecurringMovementFormView, 'recurring-movements', {
      id: 'r-1',
    })

    expect(radio(wrapper, 'Prazo indeterminado').attributes('aria-checked')).toBe('true')
    expect(radio(wrapper, 'Número de parcelas').attributes('aria-checked')).toBe('false')
    expect(field(wrapper, 'installments').exists()).toBe(false)

    await field(wrapper, 'name').setValue('Celular antigo')
    await submit(wrapper)

    expect(recurringMovementsApi.update).toHaveBeenCalledWith('r-1', {
      name: 'Celular antigo',
      active: true,
      installments: null,
      autoLaunch: false,
      classification: 'cl-1',
      costCenter: 'cc-1',
      card: null,
    })
  })

  it('refuses fewer installments than the starting one on the installments field', async () => {
    const { wrapper } = await renderStartedAtFifth(12)

    await field(wrapper, 'installments').setValue('3')
    await submit(wrapper)

    expect(recurringMovementsApi.update).not.toHaveBeenCalled()
    expect(formItemOf(wrapper, 'installments').text()).toContain(belowStarting)
    expect(field(wrapper, 'installments').attributes('aria-invalid')).toBe('true')

    await field(wrapper, 'installments').setValue('5')
    await settle()

    expect(wrapper.text()).not.toContain(belowStarting)

    await submit(wrapper)

    expect(recurringMovementsApi.update).toHaveBeenCalledWith(
      'r-1',
      expect.objectContaining({ installments: 5 }),
    )
  })

  it('applies the same rule when one with no deadline gets installments', async () => {
    const { wrapper } = await renderStartedAtFifth(null)

    await radio(wrapper, 'Número de parcelas').trigger('click')
    await field(wrapper, 'installments').setValue('3')
    await submit(wrapper)

    expect(recurringMovementsApi.update).not.toHaveBeenCalled()
    expect(formItemOf(wrapper, 'installments').text()).toContain(belowStarting)
  })

  it('asks for no period, which the form does not have', async () => {
    await render()

    expect(financialPeriodsApi.findAll).not.toHaveBeenCalled()
  })
})
