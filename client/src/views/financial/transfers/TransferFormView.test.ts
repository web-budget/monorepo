import { isHandled } from '@/utils/handledErrors'
import { deferred } from '@/test/deferred'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { transfersApi } from '@/api/transfers'
import { walletBalancesApi } from '@/api/walletBalances'
import SelectField from '@/components/forms/SelectField.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { Select } from '@/components/ui/select'
import { buttonWithText, mountView, pageOf, problem, settle } from '@/test/crud'
import TransferFormView from '@/views/financial/transfers/TransferFormView.vue'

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

type Wrapper = Awaited<ReturnType<typeof mountView>>['wrapper']

const wallets = [
  { id: 'w-1', name: 'Conta corrente' },
  { id: 'w-2', name: 'Poupança', bank: 'Banco Beta' },
]

const initialBalances: Record<string, number> = { 'w-1': 1000, 'w-2': 50 }

const balances: Record<string, number> = { ...initialBalances }

function serve() {
  vi.mocked(walletBalancesApi.findAll).mockImplementation(() =>
    Promise.resolve(
      pageOf(
        wallets.map((wallet) => ({ ...wallet, currentBalance: balances[wallet.id] })) as never[],
      ),
    ),
  )
}

async function render(location?: string) {
  serve()
  return mountView(TransferFormView, 'transfers', {}, {}, location)
}

function selects(wrapper: Wrapper) {
  return wrapper.findAllComponents(Select)
}

async function choose(wrapper: Wrapper, index: number, id: string) {
  selects(wrapper)[index]!.vm.$emit('update:modelValue', id)
  await flushPromises()
}

async function submit(wrapper: Wrapper) {
  await wrapper.find('form').trigger('submit')
  await settle()
}

describe('TransferFormView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(balances, initialBalances)
    document.body.replaceChildren()
  })

  it('shows the title, the sections and asks for the required fields', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Nova transferência')
    expect(wrapper.find('[name="description"]').attributes('placeholder')).toBeUndefined()
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual(['Carteiras', 'Valor'])
    expect(wrapper.find('button[type="submit"]').text()).toBe('Transferir')

    await submit(wrapper)

    expect(wrapper.text()).toContain('Campo obrigatório')
    expect(transfersApi.create).not.toHaveBeenCalled()
  })

  it('recalculates the statement of the transfer with the balances of the wallets', async () => {
    const { wrapper } = await render()

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('50000')
    await flushPromises()

    const statement = wrapper.find('[data-slot="transfer-statement"]').text()
    expect(statement).toMatch(/Conta corrente[\s\S]*Saldo posterior\s*R\$\s500,00/)
    expect(statement).toMatch(/Poupança[\s\S]*Saldo posterior\s*R\$\s550,00/)
  })

  it('transfers and stays on a clean form, ready for the next one', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper, router } = await render('/transfers/create')

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('50000')
    await wrapper.find('[name="description"]').setValue('Aluguel')
    await submit(wrapper)

    expect(transfersApi.create).toHaveBeenCalledWith({
      fromWallet: 'w-1',
      toWallet: 'w-2',
      value: 500,
      description: 'Aluguel',
    })
    expect(toast.success).toHaveBeenCalledWith('Transferência feita', {
      description: 'As duas carteiras ganharam uma linha no extrato.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).toBe('transfers.create')
    expect(selects(wrapper)[0]!.props('modelValue')).toBeFalsy()
    expect(selects(wrapper)[1]!.props('modelValue')).toBeFalsy()
    expect((wrapper.find('[name="value"]').element as HTMLInputElement).value).toBe('')
    expect((wrapper.find('[name="description"]').element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
    expect(document.activeElement).toBe(wrapper.findAll('button[role="combobox"]')[0]!.element)
  })

  it('leaves the cleared form without asking anything after transferring', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper, router } = await render('/transfers/create')
    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('100')
    await submit(wrapper)

    expect(router.currentRoute.value.name).toBe('transfers.create')
    await router.push('/transfers')
    await flushPromises()

    expect(useConfirmDialog().state.open).toBe(false)
    expect(router.currentRoute.value.name).toBe('transfers')
  })

  it('reads the wallets again when the origin of the link was changed', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper } = await render('/transfers/create?from=w-1')
    await choose(wrapper, 0, 'w-2')
    await choose(wrapper, 1, 'w-1')
    await wrapper.find('[name="value"]').setValue('1000')
    balances['w-1'] = 1000

    await submit(wrapper)

    expect(walletBalancesApi.findAll).toHaveBeenCalledTimes(2)
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('w-1')
    expect(wrapper.find('[data-side="from"]').text()).toMatch(
      /Conta corrente[\s\S]*Saldo anterior\s*R\$\s1\.000,00/,
    )
  })

  it('opens without changes when it starts from the wallet of the link', async () => {
    const { wrapper, router } = await render('/transfers/create?from=w-2')

    expect(wrapper.text()).not.toContain('Alterações não salvas')

    await router.push('/transfers')
    await flushPromises()

    expect(useConfirmDialog().state.open).toBe(false)
    expect(router.currentRoute.value.name).toBe('transfers')
  })

  it('goes back to the wallet of the link after transferring, with its new balance', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper } = await render('/transfers/create?from=w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('50000')
    balances['w-1'] = 500
    balances['w-2'] = 550

    await submit(wrapper)

    expect(walletBalancesApi.findAll).toHaveBeenCalledTimes(2)
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('w-1')
    expect(wrapper.find('[data-side="from"]').text()).toMatch(
      /Conta corrente[\s\S]*Saldo anterior\s*R\$\s500,00/,
    )
    expect(wrapper.find('[data-side="to"]').text()).toContain('---')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('shows the new balances when the same wallets are used twice in a row', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper } = await render()
    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('50000')
    balances['w-1'] = 500
    balances['w-2'] = 550
    await submit(wrapper)

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')

    const statement = wrapper.find('[data-slot="transfer-statement"]').text()
    expect(statement).toMatch(/Conta corrente[\s\S]*Saldo anterior\s*R\$\s500,00/)
    expect(statement).toMatch(/Poupança[\s\S]*Saldo anterior\s*R\$\s550,00/)
  })

  it('sends no note as null', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper } = await render()

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('100')
    await submit(wrapper)

    expect(transfersApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ description: null, value: 1 }),
    )
  })

  it('refuses the same wallet on both sides', async () => {
    const { wrapper } = await render()

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-1')
    await wrapper.find('[name="value"]').setValue('100')
    await submit(wrapper)

    expect(transfersApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Origem e destino precisam ser carteiras diferentes.')
  })

  it('starts from the wallet of the link when it is active', async () => {
    const { wrapper } = await render('/transfers/create?from=w-2')

    expect(wrapper.find('[data-side="from"]').text()).toContain('Poupança')
  })

  it('keeps what was typed while the wallets load and clears it after transferring', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    serve()
    let finishLoading: (page: ReturnType<typeof pageOf>) => void = () => undefined
    vi.mocked(walletBalancesApi.findAll).mockReturnValue(
      new Promise((resolve) => (finishLoading = resolve as typeof finishLoading)),
    )
    const { wrapper } = await mountView(
      TransferFormView,
      'transfers',
      {},
      {},
      '/transfers/create?from=w-2',
    )

    await wrapper.find('[name="value"]').setValue('50000')
    await wrapper.find('[name="description"]').setValue('Aluguel')
    finishLoading(pageOf(wallets))
    await flushPromises()

    expect((wrapper.find('[name="value"]').element as HTMLInputElement).value).toBe('500,00')
    expect((wrapper.find('[name="description"]').element as HTMLTextAreaElement).value).toBe(
      'Aluguel',
    )
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('w-2')
    expect(wrapper.text()).toContain('Alterações não salvas')

    await choose(wrapper, 1, 'w-1')
    await submit(wrapper)

    expect(transfersApi.create).toHaveBeenCalledWith({
      fromWallet: 'w-2',
      toWallet: 'w-1',
      value: 500,
      description: 'Aluguel',
    })
    expect((wrapper.find('[name="value"]').element as HTMLInputElement).value).toBe('')
    expect((wrapper.find('[name="description"]').element as HTMLTextAreaElement).value).toBe('')
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('w-2')
    expect(selects(wrapper)[1]!.props('modelValue')).toBeFalsy()
    expect(wrapper.text()).not.toContain('Alterações não salvas')
  })

  it('offers the wallets with their bank on both sides', async () => {
    const { wrapper } = await render()

    const expected = [
      { value: 'w-1', label: 'Conta corrente' },
      { value: 'w-2', label: 'Poupança, Banco Beta' },
    ]
    const fields = wrapper.findAllComponents(SelectField)
    expect(fields).toHaveLength(2)
    expect(fields[0]!.props('options')).toEqual(expected)
    expect(fields[1]!.props('options')).toEqual(expected)
  })

  it('ignores a wallet of the link that is not one of the active wallets', async () => {
    const { wrapper } = await render('/transfers/create?from=zzz')

    expect(wrapper.find('[data-side="from"]').text()).toContain('---')
  })

  it('shows the server error and keeps the form', async () => {
    vi.mocked(transfersApi.create).mockRejectedValue(problem(400, { error: 'inactive-wallet' }))
    const { wrapper, router } = await render()

    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('100')
    await wrapper.find('[name="description"]').setValue('Aluguel')
    await submit(wrapper)

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain('inativa')
    expect(router.currentRoute.value.name).not.toBe('transfers.detail')
    expect(selects(wrapper)[0]!.props('modelValue')).toBe('w-1')
    expect(selects(wrapper)[1]!.props('modelValue')).toBe('w-2')
    expect((wrapper.find('[name="value"]').element as HTMLInputElement).value).toBe('1,00')
    expect((wrapper.find('[name="description"]').element as HTMLTextAreaElement).value).toBe(
      'Aluguel',
    )
  })

  it('shows the server error when the wallets cannot be loaded', async () => {
    serve()
    vi.mocked(walletBalancesApi.findAll).mockRejectedValue(problem(500))

    const { wrapper } = await mountView(TransferFormView, 'transfers')

    expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(true)
  })

  it('asks before leaving with changes that were not saved', async () => {
    const { wrapper, router } = await render()
    await wrapper.find('[name="value"]').setValue('100')

    const leaving = router.push('/transfers')
    await flushPromises()
    expect(useConfirmDialog().state.open).toBe(true)
    useConfirmDialog().cancel()
    await leaving

    expect(router.currentRoute.value.name).not.toBe('transfers')
  })

  it('goes to the list of transfers from the cancel button', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Cancelar').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('transfers')
  })

  it('clears the form at once and shows no old balance while the new ones do not come', async () => {
    vi.mocked(transfersApi.create).mockResolvedValue('t-9')
    const { wrapper } = await render('/transfers/create?from=w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('50000')
    vi.mocked(walletBalancesApi.findAll).mockReturnValue(new Promise(() => {}))

    await submit(wrapper)

    expect((wrapper.find('[name="value"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).not.toContain('Alterações não salvas')
    expect(wrapper.find('[data-side="from"]').text()).not.toContain('1.000,00')
  })
})

describe('TransferFormView after being left', () => {
  async function transferring() {
    const late = deferred<string>()
    vi.mocked(transfersApi.create).mockReturnValue(late.promise)
    const { wrapper } = await render('/transfers/create')
    await choose(wrapper, 0, 'w-1')
    await choose(wrapper, 1, 'w-2')
    await wrapper.find('[name="value"]').setValue('100')
    await submit(wrapper)
    wrapper.unmount()
    return late
  }

  it('leaves the failure of the transfer to the general notice', async () => {
    const late = await transferring()
    const failure = problem(500)

    late.reject(failure)
    await settle()

    expect(isHandled(failure)).toBe(false)
  })

  it('does not take the focus of the screen opened meanwhile', async () => {
    const late = await transferring()
    document.body.innerHTML = '<form><fieldset><input /></fieldset></form>'

    late.resolve('t-9')
    await settle()

    expect(document.activeElement).toBe(document.body)
  })
})
