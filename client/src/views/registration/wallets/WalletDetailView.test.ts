import { isHandled } from '@/utils/handledErrors'
import { deferred } from '@/test/deferred'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { walletsApi } from '@/api/wallets'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { buttonWithText, mountView, namedTestRoutes, problem } from '@/test/crud'
import type { Role, WalletView } from '@/types'
import WalletDetailView from '@/views/registration/wallets/WalletDetailView.vue'

vi.mock('@/api/wallets')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const wallet: WalletView = {
  id: 'w-1',
  name: 'Main',
  type: 'BANK_ACCOUNT',
  active: true,
  description: null,
  bank: 'ACME',
  agency: '123',
  number: '456',
}

async function render(view: WalletView = wallet, roles: Role[] = ['REGISTRATION', 'FINANCIAL']) {
  vi.mocked(walletsApi.findById).mockResolvedValue(view)
  return mountView(
    WalletDetailView,
    'wallets',
    { id: 'w-1' },
    { auth: { session: { roles } } },
    undefined,
    namedTestRoutes('balances.detail'),
  )
}

describe('WalletDetailView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('shows the wallet in sections, with its name as the title and its status next to it', async () => {
    const { wrapper } = await render()

    expect(walletsApi.findById).toHaveBeenCalledWith('w-1')
    expect(wrapper.find('h1').text()).toBe('Main')
    expect(wrapper.find('[data-slot="page-description"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="page-title"]').element.parentElement!.textContent).toContain(
      'Ativa',
    )
    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      'Identificação',
      'Dados do banco',
    ])
    expect(wrapper.text()).toContain('Conta bancária')
    expect(wrapper.text()).toContain('ACME')
    expect(wrapper.text()).toContain('Agência')
    expect(wrapper.text()).toContain('123')
    expect(wrapper.text()).toContain('456')
    expect(wrapper.text()).not.toContain('Descrição')
  })

  it('shows no balance, compartments, reconciliations or balance notice', async () => {
    const { wrapper } = await render()

    expect(wrapper.text()).not.toMatch(/Saldo|Cofrinhos|Conciliações|Última|R\$/)
    expect(wrapper.find('[data-slot="balance-notice"]').exists()).toBe(false)
  })

  it('leaves the bank section out of a personal wallet', async () => {
    const { wrapper } = await render({ ...wallet, type: 'PERSONAL', bank: null })

    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual(['Identificação'])
  })

  it('shows the skeleton and no actions while the wallet is loading', async () => {
    vi.mocked(walletsApi.findById).mockReturnValue(new Promise(() => undefined))

    const { wrapper } = await mountView(WalletDetailView, 'wallets', { id: 'w-1' })

    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('dl').exists()).toBe(false)
  })

  describe('the balance link', () => {
    it('opens the balance of the wallet for someone with the financial role', async () => {
      const { wrapper, router } = await render()

      const footer = wrapper.find('[data-slot="detail-footer"]')
      expect(footer.text()).toBe('Ver saldo')

      await footer.find('a').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('balances.detail')
      expect(router.currentRoute.value.params.id).toBe('w-1')
    })

    it('leaves the card without a footer for someone without the financial role', async () => {
      const { wrapper } = await render(wallet, ['REGISTRATION'])

      expect(wrapper.find('[data-slot="detail-footer"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Ver saldo')
    })
  })

  it('goes to the edit form', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Editar').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('wallets.update')
    expect(router.currentRoute.value.params.id).toBe('w-1')
  })

  it('asks first, naming the wallet, then removes it and goes to the listing', async () => {
    const { wrapper, router } = await render()
    vi.mocked(walletsApi.remove).mockResolvedValue(undefined)
    const dialog = useConfirmDialog()

    await buttonWithText(wrapper, 'Excluir').trigger('click')

    expect(dialog.state.options.title).toBe('Excluir a carteira “Main”?')

    dialog.accept()
    await flushPromises()

    expect(walletsApi.remove).toHaveBeenCalledWith('w-1')
    expect(toast.success).toHaveBeenCalledWith('Carteira excluída', {
      description: '“Main” saiu da lista.',
      duration: 4000,
    })
    expect(router.currentRoute.value.name).toBe('wallets')
  })

  it('removes nothing when the removal is not confirmed', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Excluir').trigger('click')
    useConfirmDialog().cancel()
    await flushPromises()

    expect(walletsApi.remove).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).not.toBe('wallets')
  })

  it('shows the server error when the removal fails and stays on the page', async () => {
    const { wrapper, router } = await render()
    vi.mocked(walletsApi.remove).mockRejectedValue(
      problem(400, { error: 'data-integrity-violation' }),
    )

    await buttonWithText(wrapper, 'Excluir').trigger('click')
    useConfirmDialog().accept()
    await flushPromises()

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'vinculado a outros registros',
    )
    expect(toast.success).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).not.toBe('wallets')
  })

  it('shows the server error when the wallet cannot be loaded', async () => {
    vi.mocked(walletsApi.findById).mockRejectedValue(problem(404))

    const { wrapper } = await mountView(WalletDetailView, 'wallets', { id: 'w-9' })

    expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
      'O recurso solicitado não existe',
    )
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(false)
    expect(wrapper.find('a').text()).toBe('Voltar')
    expect(wrapper.find('a').attributes('href')).toBe('/wallets')
  })
})

describe('WalletDetailView after being left', () => {
  it.each(['succeeds', 'fails'])('stays put when the removal %s late', async (outcome) => {
    const late = deferred<void>()
    vi.mocked(walletsApi.remove).mockReturnValue(late.promise)
    const { wrapper, router } = await render()
    await buttonWithText(wrapper, 'Excluir').trigger('click')
    useConfirmDialog().accept()
    await flushPromises()
    const push = vi.spyOn(router, 'push')
    const failure = problem(500)
    wrapper.unmount()

    if (outcome === 'succeeds') {
      late.resolve()
    } else {
      late.reject(failure)
    }
    await flushPromises()

    expect(push).not.toHaveBeenCalled()
    expect(isHandled(failure)).toBe(false)
  })
})
