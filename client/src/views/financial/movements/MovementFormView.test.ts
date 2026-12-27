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
import { walletBalancesApi } from '@/api/walletBalances'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import SelectField from '@/components/forms/SelectField.vue'
import { Select } from '@/components/ui/select'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { comboboxField, pickComboboxValue } from '@/test/combobox'
import { mountView, pageOf, problem, settle } from '@/test/crud'
import type {
  ClassificationListView,
  CostCenterListView,
  FinancialPeriodListView,
  MovementView,
  PagedResponse,
  WalletBalanceView,
} from '@/types'
import MovementFormView from '@/views/financial/movements/MovementFormView.vue'

vi.mock('@/api/movements')
vi.mock('@/api/financialPeriods')
vi.mock('@/api/financialLookups')
vi.mock('@/api/walletBalances')
vi.mock('@/api/invoices')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

type Wrapper = Awaited<ReturnType<typeof mountView>>['wrapper']

const periods = [
  {
    id: 'p-11',
    name: 'Novembro',
    startingAt: '2026-11-01',
    endingAt: '2026-11-30',
    status: 'OPEN',
    expired: false,
  },
  {
    id: 'p-10',
    name: 'Outubro',
    startingAt: '2026-10-01',
    endingAt: '2026-10-31',
    status: 'OPEN',
    expired: true,
  },
  {
    id: 'p-09',
    name: 'Setembro',
    startingAt: '2026-09-01',
    endingAt: '2026-09-30',
    status: 'CLOSED',
    expired: false,
  },
] as FinancialPeriodListView[]

const existing: MovementView = {
  id: 'm-1',
  name: 'Conta de água',
  type: 'EXPENSE',
  value: 96.12,
  estimated: false,
  dueDate: '2026-11-20',
  status: 'OPEN',
  overdue: false,
  classification: { id: 'cl-1', name: 'Moradia', type: 'EXPENSE' },
  costCenter: { id: 'cc-1', name: 'Casa', fullName: 'Casa' },
  financialPeriod: { id: 'p-10', name: 'Outubro', status: 'OPEN', expired: true },
  description: 'Mensal',
  payment: null,
}

function field(wrapper: Wrapper, name: string) {
  return wrapper.find(`[name="${name}"]`)
}

function selects(wrapper: Wrapper) {
  return wrapper.findAllComponents(Select)
}

function optionsOf(wrapper: Wrapper, index: number) {
  return wrapper.findAllComponents(SelectField)[index]!.props('options')
}

function segmented(wrapper: Wrapper, name: string) {
  return wrapper
    .findAllComponents(SegmentedField)
    .find((component) => component.props('name') === name)!
}

async function choose(wrapper: Wrapper, name: string, label: string) {
  const button = segmented(wrapper, name)
    .findAll('button')
    .find((candidate) => candidate.text() === label)!
  await button.trigger('click')
  await settle()
}

async function submit(wrapper: Wrapper) {
  await wrapper.find('form').trigger('submit')
  await settle()
}

function serve(content = periods) {
  vi.mocked(financialPeriodsApi.findAll).mockResolvedValue(pageOf(content))
  vi.mocked(financialCostCentersApi.findAll).mockResolvedValue(
    pageOf([{ id: 'cc-1', name: 'Casa', fullName: 'Casa' }] as CostCenterListView[]),
  )
  vi.mocked(financialClassificationsApi.findAll).mockResolvedValue(
    pageOf([
      { id: 'cl-1', name: 'Moradia', type: 'EXPENSE', active: true },
      { id: 'cl-2', name: 'Salário', type: 'INCOME', active: true },
    ] as ClassificationListView[]),
  )
  vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
    pageOf([
      { id: 'w-1', name: 'Conta corrente', bank: 'Banco Alfa', currentBalance: 1234.5 },
      { id: 'w-2', name: 'Poupança', currentBalance: -10 },
    ] as never[]),
  )
  vi.mocked(financialCardsApi.findAll).mockResolvedValue(
    pageOf([{ id: 'k-1', name: 'Visa Platinum' }] as never[]),
  )
  vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([{ id: 'i-1' }] as never[]))
}

async function render(id?: string, content = periods) {
  serve(content)
  return mountView(MovementFormView, 'movements', id ? { id } : {})
}

async function fillBasics(wrapper: Wrapper) {
  await field(wrapper, 'name').setValue('Conta de água')
  await field(wrapper, 'value').setValue('9612')
  pickComboboxValue(wrapper, 'costCenter', 'cc-1')
  pickComboboxValue(wrapper, 'classification', 'cl-1')
}

async function turnOnPaid(wrapper: Wrapper) {
  await wrapper.find('button[role="switch"]').trigger('click')
  await settle()
}

describe('MovementFormView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the title, the sections and asks for the required fields', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Novo movimento')
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      'Tipo',
      'Identificação',
      'Classificação',
      'Pagamento',
    ])
    expect(wrapper.find('button[type="submit"]').text()).toBe('Lançar')

    await submit(wrapper)

    expect(wrapper.text()).toContain('Campo obrigatório')
    expect(movementsApi.create).not.toHaveBeenCalled()
  })

  it('does not ask about unsaved changes just from opening the form', async () => {
    const { router } = await render()

    await router.push('/movements')
    await settle()

    expect(useConfirmDialog().state.open).toBe(false)
    expect(router.currentRoute.value.name).toBe('movements')
  })

  it('offers the type as a segmented field with expense chosen', async () => {
    const { wrapper } = await render()

    const type = segmented(wrapper, 'type')
    expect(type.findAll('button').map((button) => button.text())).toEqual(['Despesa', 'Receita'])
    expect(type.findAll('button').map((button) => button.attributes('aria-pressed'))).toEqual([
      'true',
      'false',
    ])
  })

  it('shows examples as placeholders and the help of the value', async () => {
    const { wrapper } = await render()

    expect(field(wrapper, 'name').attributes('placeholder')).toBe('Ex.: Conta de água')
    expect(wrapper.text()).toContain('Maior que zero.')
    expect(wrapper.text()).toContain('Opcional. Vazio vale hoje.')
    expect(wrapper.text()).toContain('Só períodos abertos.')
    expect(wrapper.text()).toContain('Só aparecem classificações de despesa.')
    expect(field(wrapper, 'description').exists()).toBe(false)
  })

  it('changes the example, the help and the classifications when the type is income', async () => {
    const { wrapper } = await render()

    await choose(wrapper, 'type', 'Receita')

    expect(field(wrapper, 'name').attributes('placeholder')).toBe('Ex.: Salário de dezembro')
    expect(wrapper.text()).toContain('Só aparecem classificações de receita.')
    expect(comboboxField(wrapper, 'classification').props('options')).toEqual([
      { value: 'cl-2', label: 'Salário' },
    ])
  })

  it('lists only the open periods, marking the expired one', async () => {
    const { wrapper } = await render()

    expect(optionsOf(wrapper, 0)).toEqual([
      { value: 'p-11', label: 'Novembro' },
      { value: 'p-10', label: 'Outubro · expirado' },
    ])
  })

  it('posts a movement in the period that contains today and stays on the cleared form', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper, router } = await render()

    await fillBasics(wrapper)
    await field(wrapper, 'dueDate').setValue('25112026')
    await field(wrapper, 'dueDate').trigger('blur')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith({
      name: 'Conta de água',
      type: 'EXPENSE',
      value: 96.12,
      dueDate: '2026-11-25',
      financialPeriod: 'p-11',
      costCenter: 'cc-1',
      classification: 'cl-1',
      description: null,
      payment: null,
    })
    expect(toast.success).toHaveBeenCalledWith('Movimento lançado', {
      description: 'Ele aparece em aberto no período.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).not.toBe('movements.detail')
    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('')
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('p-11')
  })

  it('posts an income of the chosen period', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    await choose(wrapper, 'type', 'Receita')
    selects(wrapper)[0]!.vm.$emit('update:modelValue', 'p-10')
    await field(wrapper, 'name').setValue('Salário')
    await field(wrapper, 'value').setValue('840000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-1')
    pickComboboxValue(wrapper, 'classification', 'cl-2')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'INCOME',
        value: 8400,
        financialPeriod: 'p-10',
        classification: 'cl-2',
        dueDate: null,
      }),
    )
  })

  it('keeps the period empty when there is no open period', async () => {
    const { wrapper } = await render(undefined, [periods[2]!])

    await fillBasics(wrapper)
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Campo obrigatório')
  })

  it('opens with no wallet and no card when there are none', async () => {
    serve()
    vi.mocked(walletBalancesApi.findAll).mockResolvedValue(pageOf([]))
    vi.mocked(financialCardsApi.findAll).mockResolvedValue(pageOf([]))
    const { wrapper } = await mountView(MovementFormView, 'movements')

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Campo obrigatório')
  })

  it('posts an already paid movement with the preselected wallet and the discount', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    expect(field(wrapper, 'wallet').exists()).toBe(false)
    await turnOnPaid(wrapper)
    expect(wrapper.find('button[type="submit"]').text()).toBe('Lançar e pagar')

    await fillBasics(wrapper)
    await field(wrapper, 'discount').setValue('1000')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment: { wallet: 'w-1', paidOn: '2026-11-21', discount: 10 },
      }),
    )
    expect(toast.success).toHaveBeenCalledWith('Movimento lançado', {
      description: 'Lançado já pago, com o pagamento registrado.',
      duration: 4000,
    })
  })

  it('shows the balance of each wallet in its option', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)

    expect(optionsOf(wrapper, 1)).toEqual([
      {
        value: 'w-1',
        label: expect.stringMatching(/^Conta corrente, Banco Alfa · saldo R\$\s1\.234,50$/),
      },
      { value: 'w-2', label: expect.stringMatching(/^Poupança · saldo −R\$\s10,00$/) },
    ])
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-1')
  })

  it('asks for the wallet of an already paid movement', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    selects(wrapper)[1]!.vm.$emit('update:modelValue', '')
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Campo obrigatório')
  })

  it('refuses a discount as big as the value', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    await field(wrapper, 'discount').setValue('9612')
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('O desconto precisa ser menor que o valor.')
  })

  it('asks for the date of an already paid movement', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    await field(wrapper, 'paidOn').setValue('')
    await field(wrapper, 'paidOn').trigger('blur')
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
  })

  it('does not post a movement whose due date is not a date, and says so', async () => {
    const { wrapper } = await render()

    await fillBasics(wrapper)
    await field(wrapper, 'dueDate').setValue('31022026')
    await field(wrapper, 'dueDate').trigger('blur')
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Data inválida.')
    expect((field(wrapper, 'dueDate').element as HTMLInputElement).value).toBe('31022026')
  })

  it('posts the movement once the due date is fixed', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    await fillBasics(wrapper)
    await field(wrapper, 'dueDate').setValue('31022026')
    await field(wrapper, 'dueDate').trigger('blur')
    await submit(wrapper)
    await field(wrapper, 'dueDate').setValue('28022026')
    await field(wrapper, 'dueDate').trigger('blur')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: '2026-02-28' }),
    )
  })

  it('does not post an already paid movement whose payment date is not a date', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    await field(wrapper, 'paidOn').setValue('31022026')
    await field(wrapper, 'paidOn').trigger('blur')
    await submit(wrapper)

    expect(movementsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Data inválida.')
    expect(wrapper.text()).not.toContain('Campo obrigatório')
  })

  it('offers to pay by wallet or card only for an expense', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    expect(
      segmented(wrapper, 'via')
        .findAll('button')
        .map((button) => button.text()),
    ).toEqual(['Carteira', 'Cartão de crédito'])

    await choose(wrapper, 'type', 'Receita')

    expect(wrapper.findAllComponents(SegmentedField).map((item) => item.props('name'))).toEqual([
      'type',
    ])
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-1')
  })

  it('posts an expense paid on the card', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')
    await fillBasics(wrapper)

    expect(wrapper.text()).not.toContain('Entra na fatura aberta do período.')
    expect(wrapper.text()).not.toContain('Poupança')
    expect(invoicesApi.findAll).toHaveBeenLastCalledWith({
      card: 'k-1',
      financialPeriod: 'p-11',
      statuses: ['OPEN'],
      size: 1,
    })
    expect(wrapper.find('[data-slot="no-open-invoice"]').exists()).toBe(false)

    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment: { card: 'k-1', paidOn: '2026-11-21', discount: 0 },
      }),
    )
  })

  it('opens the paid fields with the defaults again after creating a paid movement', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper, router } = await render()

    await turnOnPaid(wrapper)
    await fillBasics(wrapper)
    vi.mocked(walletBalancesApi.findAll).mockResolvedValue(
      pageOf([
        { id: 'w-1', name: 'Conta corrente', bank: 'Banco Alfa', currentBalance: 1138.38 },
        { id: 'w-2', name: 'Poupança', currentBalance: -10 },
      ] as never[]),
    )
    await submit(wrapper)
    await turnOnPaid(wrapper)

    expect(segmented(wrapper, 'via').find('[aria-pressed="true"]').text()).toBe('Carteira')
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-1')
    expect(optionsOf(wrapper, 1)[0]!.label).toMatch(/saldo R\$\s1\.138,38$/)
    expect((field(wrapper, 'paidOn').element as HTMLInputElement).value).toBe('21/11/2026')

    await turnOnPaid(wrapper)

    expect(wrapper.text()).not.toContain('Alterações não salvas')

    await router.push('/movements')
    await settle()

    expect(useConfirmDialog().state.open).toBe(false)
    expect(router.currentRoute.value.name).toBe('movements')
  })

  it('opens the card default again after creating a movement paid on the card', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')
    await fillBasics(wrapper)
    await submit(wrapper)
    await turnOnPaid(wrapper)

    expect(segmented(wrapper, 'via').find('[aria-pressed="true"]').text()).toBe('Carteira')
    await choose(wrapper, 'via', 'Cartão de crédito')

    expect(selects(wrapper)[1]!.props('modelValue')).toBe('k-1')

    await choose(wrapper, 'via', 'Carteira')
    await turnOnPaid(wrapper)

    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('brings the defaults back when the paid fields are hidden and shown again', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')
    await field(wrapper, 'paidOn').setValue('01012026')
    await field(wrapper, 'paidOn').trigger('blur')
    await field(wrapper, 'discount').setValue('1000')
    await turnOnPaid(wrapper)
    await turnOnPaid(wrapper)

    expect(segmented(wrapper, 'via').find('[aria-pressed="true"]').text()).toBe('Carteira')
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-1')
    expect((field(wrapper, 'paidOn').element as HTMLInputElement).value).toBe('21/11/2026')
    expect((field(wrapper, 'discount').element as HTMLInputElement).value).not.toContain('10,00')
  })

  it('keeps the wallet default when the type changes between expense and income', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')
    await choose(wrapper, 'type', 'Receita')
    await choose(wrapper, 'type', 'Despesa')

    expect(segmented(wrapper, 'via').find('[aria-pressed="true"]').text()).toBe('Carteira')
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-1')
  })

  it('keeps what was typed while the options were loading and clears it after creating', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    serve()
    let release!: (page: PagedResponse<WalletBalanceView>) => void
    vi.mocked(walletBalancesApi.findAll).mockReturnValue(
      new Promise((resolve) => {
        release = resolve
      }),
    )
    const { wrapper } = await mountView(MovementFormView, 'movements')

    await field(wrapper, 'name').setValue('Salário')
    await choose(wrapper, 'type', 'Receita')
    release(
      pageOf([{ id: 'w-1', name: 'Conta corrente', currentBalance: 10 }] as WalletBalanceView[]),
    )
    await settle()

    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('Salário')
    expect(segmented(wrapper, 'type').find('[aria-pressed="true"]').text()).toBe('Receita')

    await field(wrapper, 'value').setValue('840000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-1')
    pickComboboxValue(wrapper, 'classification', 'cl-2')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledTimes(1)
    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('')
    expect(segmented(wrapper, 'type').find('[aria-pressed="true"]').text()).toBe('Despesa')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('creates the movement even when the wallets cannot be read again', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()

    await fillBasics(wrapper)
    vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledTimes(1)
    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('warns when there is no open invoice of the card in the period', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')

    expect(wrapper.find('[data-slot="no-open-invoice"]').text()).toContain(
      'Não há fatura aberta de Visa Platinum em Novembro',
    )
    expect(wrapper.find('[data-slot="no-open-invoice"]').text()).toContain('Nada é lançado.')

    await choose(wrapper, 'via', 'Carteira')

    expect(wrapper.find('[data-slot="no-open-invoice"]').exists()).toBe(false)
  })

  it('names no card or period in the warning while they are not chosen', async () => {
    const { wrapper } = await render(undefined, [periods[2]!])
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))
    vi.mocked(financialCardsApi.findAll).mockResolvedValue(pageOf([]))

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')

    expect(wrapper.find('[data-slot="no-open-invoice"]').exists()).toBe(false)
    expect(invoicesApi.findAll).not.toHaveBeenCalled()
  })

  it('shows the period of a closed status in the list when editing it', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue({
      ...existing,
      financialPeriod: { id: 'p-09', name: 'Setembro', status: 'CLOSED', expired: false },
    })

    const { wrapper } = await render('m-1')

    expect(optionsOf(wrapper, 0)).toEqual([
      { value: 'p-11', label: 'Novembro' },
      { value: 'p-10', label: 'Outubro · expirado' },
      { value: 'p-09', label: 'Setembro · encerrado' },
    ])
  })

  it('loads a movement for editing with the type locked and the period editable', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(existing)

    const { wrapper } = await render('m-1')

    expect(wrapper.find('h1').text()).toBe('Editar movimento')
    expect((field(wrapper, 'name').element as HTMLInputElement).value).toBe('Conta de água')
    expect((field(wrapper, 'value').element as HTMLInputElement).value).toMatch(/96,12/)
    const buttons = segmented(wrapper, 'type').findAll('button')
    expect(buttons.map((button) => button.text())).toEqual(['Despesa', 'Receita'])
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['true', 'false'])
    expect(buttons.every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.text()).toContain('O tipo não muda depois de lançado.')
    expect(wrapper.findAllComponents(SegmentedField).map((item) => item.props('name'))).toEqual([
      'type',
    ])
    expect(wrapper.findAll('h2').map((title) => title.text())).not.toContain('Pagamento')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Salvar')
    expect(wrapper.findAllComponents(SelectField)[0]!.props('disabled')).toBeFalsy()
    expect(comboboxField(wrapper, 'costCenter').props('disabled')).toBeFalsy()
  })

  it('saves the movement in the period chosen while editing', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(existing)
    vi.mocked(movementsApi.update).mockResolvedValue(existing)
    const { wrapper } = await render('m-1')

    selects(wrapper)[0]!.vm.$emit('update:modelValue', 'p-11')
    await submit(wrapper)

    expect(movementsApi.update).toHaveBeenCalledWith(
      'm-1',
      expect.objectContaining({ financialPeriod: 'p-11' }),
    )
  })

  it('shows an income being edited as income and one without cost center', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue({
      ...existing,
      type: 'INCOME',
      costCenter: null,
      classification: null,
    })

    const { wrapper } = await render('m-1')

    const buttons = segmented(wrapper, 'type').findAll('button')
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true'])
    expect(buttons.every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('saves the changes and goes to the detail', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(existing)
    vi.mocked(movementsApi.update).mockResolvedValue(existing)
    const { wrapper, router } = await render('m-1')

    await field(wrapper, 'name').setValue('Conta de luz')
    await submit(wrapper)

    expect(movementsApi.update).toHaveBeenCalledWith('m-1', {
      name: 'Conta de luz',
      value: 96.12,
      dueDate: '2026-11-20',
      financialPeriod: 'p-10',
      costCenter: 'cc-1',
      classification: 'cl-1',
      description: 'Mensal',
    })
    expect(toast.success).toHaveBeenCalledWith('Alterações salvas', {
      description: undefined,
      duration: 4000,
    })
    expect(router.currentRoute.value.name).toBe('movements.detail')
  })

  it('shows the server error on top', async () => {
    vi.mocked(movementsApi.create).mockRejectedValue(
      problem(400, { error: 'financial-period-not-open' }),
    )
    const { wrapper } = await render()

    await fillBasics(wrapper)
    await submit(wrapper)

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain('não está aberto')
  })

  it('shows the server error when the target period of the edit is not open', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(existing)
    vi.mocked(movementsApi.update).mockRejectedValue(
      problem(400, { error: 'move-target-not-open' }),
    )
    const { wrapper } = await render('m-1')

    selects(wrapper)[0]!.vm.$emit('update:modelValue', 'p-11')
    await submit(wrapper)

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain('período de destino')
  })

  it('shows the server error when the options cannot be loaded', async () => {
    serve()
    vi.mocked(financialCostCentersApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(MovementFormView, 'movements')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
  })
})

function money(wrapper: Wrapper, name: string) {
  return (field(wrapper, name).element as HTMLInputElement).value
}

async function turnOnPaidWithValue(wrapper: Wrapper) {
  await fillBasics(wrapper)
  await turnOnPaid(wrapper)
}

function paymentSection(wrapper: Wrapper) {
  return wrapper
    .findAll('section')
    .find((candidate) => candidate.find('h2').text() === 'Pagamento')!
}

describe('MovementFormView payment section', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('lays the expense payment out as the toggle, paid by, wallet, date, amount to pay and discount', async () => {
    const { wrapper } = await render()

    await turnOnPaid(wrapper)

    const section = paymentSection(wrapper)
    const labels = section.findAll('label').map((label) => label.text().replace(/\*/g, '').trim())
    expect(labels).toEqual([
      'Lançar já pago',
      'Pago por',
      'Carteira',
      'Data do pagamento',
      'Valor a pagar',
      'Desconto',
    ])
    expect(section.findAll('[data-slot="form-description"]')).toHaveLength(0)
    expect(segmented(wrapper, 'via').classes()).toContain('md:col-span-3')
    expect(section.find('.md\\:grid-cols-3').exists()).toBe(true)
  })

  it('opens the amount to pay with the movement value and no discount', async () => {
    const { wrapper } = await render()

    await turnOnPaidWithValue(wrapper)

    expect(money(wrapper, 'amountToPay')).toBe('96,12')
    expect(money(wrapper, 'discount')).toBe('0,00')
  })

  it('fills the discount from the amount to pay and the amount to pay from the discount', async () => {
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)

    await field(wrapper, 'amountToPay').setValue('8000')
    expect(money(wrapper, 'discount')).toBe('16,12')

    await field(wrapper, 'discount').setValue('2000')
    expect(money(wrapper, 'amountToPay')).toBe('76,12')
  })

  it('goes back to the new value and no discount when the movement value changes', async () => {
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)
    await field(wrapper, 'discount').setValue('2000')

    await field(wrapper, 'value').setValue('20000')

    expect(money(wrapper, 'amountToPay')).toBe('200,00')
    expect(money(wrapper, 'discount')).toBe('0,00')
  })

  it('empties the amount to pay when the movement value is cleared', async () => {
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)

    await field(wrapper, 'discount').setValue('2000')
    await field(wrapper, 'value').setValue('')

    expect(money(wrapper, 'amountToPay')).toBe('')
    expect(money(wrapper, 'discount')).toBe('0,00')
  })

  it('does not look edited after loading a movement to edit', async () => {
    vi.mocked(movementsApi.findById).mockResolvedValue(existing)

    const { wrapper, router } = await render('m-1')
    await router.push('/movements')
    await settle()

    expect(wrapper.text()).not.toContain('Alterações não salvas')
    expect(useConfirmDialog().state.open).toBe(false)
  })

  it('opens the amounts blank again after a paid movement is posted and the form is cleared', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)
    await submit(wrapper)

    await turnOnPaid(wrapper)

    expect(money(wrapper, 'amountToPay')).toBe('')
    expect(money(wrapper, 'discount')).toBe('')
  })

  it('opens the amount to pay with the value typed before the toggle was turned on again', async () => {
    const { wrapper } = await render()
    await fillBasics(wrapper)

    await turnOnPaid(wrapper)
    await turnOnPaid(wrapper)
    await turnOnPaid(wrapper)

    expect(money(wrapper, 'amountToPay')).toBe('96,12')
  })

  it('refuses an amount to pay above the movement value and posts nothing', async () => {
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)

    await field(wrapper, 'amountToPay').setValue('10000')
    await submit(wrapper)

    expect(wrapper.text()).toContain(
      'Valor maior que o do movimento. Para pagar mais, edite o movimento.',
    )
    expect(movementsApi.create).not.toHaveBeenCalled()
  })

  it('asks for the amount to pay when it is cleared', async () => {
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)

    await field(wrapper, 'amountToPay').setValue('')
    await submit(wrapper)

    expect(wrapper.text()).toContain('Campo obrigatório')
    expect(movementsApi.create).not.toHaveBeenCalled()
  })

  it('sends only the discount computed from the amount to pay', async () => {
    vi.mocked(movementsApi.create).mockResolvedValue('m-9')
    const { wrapper } = await render()
    await turnOnPaidWithValue(wrapper)

    await field(wrapper, 'amountToPay').setValue('8000')
    await submit(wrapper)

    expect(movementsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment: { wallet: 'w-1', paidOn: '2026-11-21', discount: 16.12 },
      }),
    )
  })

  it('words the income payment as a receipt, without the way to pay', async () => {
    const { wrapper } = await render()
    await choose(wrapper, 'type', 'Receita')
    await field(wrapper, 'name').setValue('Salário')
    await field(wrapper, 'value').setValue('840000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-1')
    pickComboboxValue(wrapper, 'classification', 'cl-2')

    await turnOnPaid(wrapper)

    expect(wrapper.text()).toContain('Lançar já recebido')
    expect(wrapper.text()).toContain('Valor a receber')
    expect(wrapper.text()).not.toContain('Pago por')
    expect(wrapper.find('button[type="submit"]').text()).toBe('Lançar e receber')

    await field(wrapper, 'amountToPay').setValue('900000')
    await submit(wrapper)

    expect(wrapper.text()).toContain(
      'Valor maior que o do movimento. Para receber mais, edite o movimento.',
    )
    expect(movementsApi.create).not.toHaveBeenCalled()
  })

  it('shows the missing invoice above the form card and blocks the submit', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')

    const alert = wrapper.find('[data-slot="no-open-invoice"]')
    expect(alert.exists()).toBe(true)
    expect(wrapper.find('form').element.contains(alert.element)).toBe(false)
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()

    await choose(wrapper, 'via', 'Carteira')

    expect(wrapper.find('[data-slot="no-open-invoice"]').exists()).toBe(false)
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('does not show the missing invoice while the movement is not paid', async () => {
    const { wrapper } = await render()
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))

    await turnOnPaid(wrapper)
    await choose(wrapper, 'via', 'Cartão de crédito')
    await turnOnPaid(wrapper)

    expect(wrapper.find('[data-slot="no-open-invoice"]').exists()).toBe(false)
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
