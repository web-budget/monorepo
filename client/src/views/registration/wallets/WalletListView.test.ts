import { isHandled } from '@/utils/handledErrors'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { walletsApi } from '@/api/wallets'
import { Select } from '@/components/ui/select'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { deferred } from '@/test/deferred'
import {
  buttonWithText,
  chooseRowAction,
  expectLimparToDefault,
  expectStandardBar,
  mountView,
  pageOf,
  problem,
  serveListing,
  settle,
  useCompactViewport,
} from '@/test/crud'
import type { WalletListView } from '@/types'
import WalletListView_ from '@/views/registration/wallets/WalletListView.vue'

vi.mock('@/api/wallets')
vi.mock('@/api/reconciliations')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const wallets: WalletListView[] = [
  {
    id: 'w-1',
    name: 'Main',
    type: 'BANK_ACCOUNT',
    bank: 'ACME',
    agency: '1234-5',
    number: '98765-0',
    active: true,
  },
  {
    id: 'w-2',
    name: 'Cash',
    type: 'PERSONAL',
    bank: null,
    agency: null,
    number: null,
    active: false,
  },
]

const COUNTS = { active: 4, inactive: 1, total: 5 }

function serve(content = wallets, total = content.length, counts = COUNTS) {
  serveListing(walletsApi, content, total, counts)
}

async function render(content = wallets, total = content.length, counts = COUNTS) {
  serve(content, total, counts)
  return mountView(WalletListView_, 'wallets')
}

function stateOf(wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) {
  return ['empty', 'no-result', 'error'].find((kind) =>
    wrapper.find(`[data-state="${kind}"]`).exists(),
  )
}

function listing() {
  return vi.mocked(walletsApi.findAll).mock.calls
}

describe('WalletListView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  afterEach(() => {
    useCompactViewport(false)
  })

  it('introduces the page with a title, a description and the action to create', async () => {
    const { wrapper } = await render()

    expect(wrapper.find('h1').text()).toBe('Carteiras')
    expect(wrapper.find('[data-slot="page-description"]').text()).toContain(
      'Contas, investimentos e dinheiro em espécie.',
    )
    expect(wrapper.find('[data-slot="page-actions"]').text()).toBe('Criar')
  })

  it('loads the active wallets on mount and lists them', async () => {
    const { wrapper } = await render()

    expect(walletsApi.findAll).toHaveBeenCalledWith({
      filter: '',
      status: 'ACTIVE',
      page: 0,
      size: 25,
      sort: 'name,asc',
    })
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.text()).toContain('Main')
    expect(rows[0]!.text()).toContain('ACME')
    expect(rows[0]!.text()).toContain('Conta bancária')
    expect(rows[0]!.text()).toContain('1234-5 / 98765-0')
    expect(rows[1]!.text()).toContain('Cash')
    expect(rows[1]!.text()).toContain('Pessoal')
    expect(rows[1]!.text()).toContain('—')
  })

  it('labels the status of a wallet in the feminine, as the tabs do', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('tbody [data-slot="badge"]').map((badge) => badge.text())).toEqual([
      'Ativa',
      'Inativa',
    ])
  })

  it('offers the statuses with the active ones first, each with its count', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('[aria-pressed]').map((button) => button.text())).toEqual([
      'Ativas 4',
      'Inativas 1',
      'Todas 5',
    ])
    expect(buttonWithText(wrapper, 'Ativas').attributes('aria-pressed')).toBe('true')
    expect(walletsApi.counts).toHaveBeenCalledExactlyOnceWith({ filter: '', status: 'ALL' })
    expect(walletsApi.findAll).toHaveBeenCalledTimes(1)
  })

  it('shows a skeleton while the first load is under way', async () => {
    vi.mocked(walletsApi.findAll).mockReturnValue(new Promise(() => undefined))

    const { wrapper } = await mountView(WalletListView_, 'wallets')

    expect(wrapper.findAll('[aria-label="Carregando..."]')).toHaveLength(3)
    expect(stateOf(wrapper)).toBeUndefined()
  })

  it('searches by the typed filter, from the first page', async () => {
    const { wrapper } = await render(wallets, 40)
    await buttonWithText(wrapper, '2').trigger('click')
    await flushPromises()

    await wrapper.find('input').setValue('Mai')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ filter: 'Mai', page: 0 }))
  })

  it('says how many wallets were found for the applied search, in plural and singular', async () => {
    const { wrapper } = await render(wallets, 2)
    expect(wrapper.text()).toContain('1–2 de 2')

    await wrapper.find('input').setValue('Ma')
    expect(wrapper.text()).toContain('1–2 de 2')

    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.text()).toContain('2 carteiras encontradas para “Ma”')
    expect(wrapper.text()).not.toContain('1–2 de 2')

    serve([wallets[0]!], 1)
    await wrapper.find('input').setValue('Main')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.text()).toContain('1 carteira encontrada para “Main”')
  })

  it('goes back to the range when the search is cleared', async () => {
    const { wrapper } = await render(wallets, 2)
    await wrapper.find('input').setValue('Ma')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('1–2 de 2')
    expect(wrapper.text()).not.toContain('encontradas')
  })

  it('filters by status from the first page', async () => {
    const { wrapper } = await render()

    await buttonWithText(wrapper, 'Todas').trigger('click')
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ status: 'ALL', page: 0 }))
  })

  it('clears the text of the search and keeps the status', async () => {
    const { wrapper } = await render()
    await buttonWithText(wrapper, 'Todas').trigger('click')
    await wrapper.find('input').setValue('Mai')

    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(
      expect.objectContaining({ filter: '', status: 'ALL' }),
    )
  })

  it('shows only the registration data, with no balance column', async () => {
    const { wrapper } = await render()

    expect(wrapper.findAll('thead th').map((header) => header.text())).toEqual([
      'Situação',
      'Nome',
      'Tipo',
      'Banco',
      'Agência / conta',
      'Ações',
    ])
    expect(wrapper.text()).not.toMatch(/Total|Livre|Saldo/)
  })

  it('opens sorted by name ascending, with the default order out of the URL', async () => {
    const { wrapper, router } = await render()

    expect(
      wrapper
        .findAll('th')
        .find((header) => header.text() === 'Nome')!
        .attributes('aria-sort'),
    ).toBe('ascending')
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('toggles the name order from the header and keeps the choice in the URL', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Nome').trigger('click')
    await flushPromises()
    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ sort: 'name,desc' }))
    expect(router.currentRoute.value.query).toEqual({ sort: 'name,desc' })

    await buttonWithText(wrapper, 'Nome').trigger('click')
    await flushPromises()
    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ sort: 'name,asc' }))
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('sorts by the type', async () => {
    const { wrapper } = await render()

    await buttonWithText(wrapper, 'Tipo').trigger('click')
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ sort: 'type,asc' }))
  })

  it('goes to another page and changes the page size', async () => {
    const { wrapper } = await render(wallets, 40)

    await buttonWithText(wrapper, '2').trigger('click')
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ page: 1, size: 25 }))

    wrapper.getComponent(Select).vm.$emit('update:modelValue', '50')
    await flushPromises()

    expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ page: 0, size: 50 }))
  })

  describe('the state in the URL', () => {
    const SHARED = '/wallets?filter=Mai&status=ALL&page=2&size=50&sort=name,desc'

    it('opens exactly the state of the URL', async () => {
      serve(wallets, 70)

      const { wrapper } = await mountView(WalletListView_, 'wallets', {}, {}, SHARED)

      expect(listing()[0]![0]).toEqual({
        filter: 'Mai',
        status: 'ALL',
        page: 1,
        size: 50,
        sort: 'name,desc',
      })
      expect((wrapper.find('input').element as HTMLInputElement).value).toBe('Mai')
      expect(buttonWithText(wrapper, 'Todas').attributes('aria-pressed')).toBe('true')
      expect(
        wrapper
          .findAll('th')
          .find((header) => header.text() === 'Nome')!
          .attributes('aria-sort'),
      ).toBe('descending')
      expect(wrapper.text()).toContain('70 carteiras encontradas para “Mai”')
    })

    it('keeps the shared state in the URL after opening', async () => {
      serve(wallets, 70)

      const { router } = await mountView(WalletListView_, 'wallets', {}, {}, SHARED)

      expect(router.currentRoute.value.fullPath).toBe(SHARED)
    })

    it('falls back to the defaults for invalid values and cleans the URL', async () => {
      serve()

      const { wrapper, router } = await mountView(
        WalletListView_,
        'wallets',
        {},
        {},
        '/wallets?status=NOPE&page=-3&size=7&sort=secret,asc',
      )

      expect(listing()[0]![0]).toEqual({
        filter: '',
        status: 'ACTIVE',
        page: 0,
        size: 25,
        sort: 'name,asc',
      })
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
      expect(router.currentRoute.value.query).toEqual({})
    })

    it('starts from the defaults even when the store kept another state', async () => {
      serve()
      const state = {
        wallets: {
          pageRequest: {
            filterText: 'old',
            status: 'ALL',
            current: 3,
            size: 100,
            direction: 'asc',
            sortField: 'bank',
          },
        },
      }

      await mountView(WalletListView_, 'wallets', {}, state)

      expect(listing()[0]![0]).toEqual({
        filter: '',
        status: 'ACTIVE',
        page: 0,
        size: 25,
        sort: 'name,asc',
      })
    })

    it('writes each change of search, status, page, size and sort to the URL without piling up history', async () => {
      serve(wallets, 70)
      const { wrapper, router } = await mountView(WalletListView_, 'wallets')
      const push = vi.spyOn(router, 'push')
      const query = () => router.currentRoute.value.query

      await wrapper.find('input').setValue('Mai')
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai' })

      await buttonWithText(wrapper, 'Todas').trigger('click')
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai', status: 'ALL' })

      await buttonWithText(wrapper, '2').trigger('click')
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai', status: 'ALL', page: '2' })

      wrapper.getComponent(Select).vm.$emit('update:modelValue', '50')
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai', status: 'ALL', size: '50' })

      await buttonWithText(wrapper, 'Nome').trigger('click')
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai', status: 'ALL', size: '50', sort: 'name,desc' })

      await buttonWithText(wrapper, 'Ativas').trigger('click')
      await flushPromises()
      expect(query()).toEqual({ filter: 'Mai', size: '50', sort: 'name,desc' })
      expect(push).not.toHaveBeenCalled()
    })

    it('reloads the list when the URL changes while it is open', async () => {
      serve()
      const { wrapper, router } = await mountView(WalletListView_, 'wallets', {}, {}, '/wallets')

      await router.push('/wallets?status=INACTIVE&page=3')
      await flushPromises()

      expect(listing().slice(-1)[0]![0]).toEqual(
        expect.objectContaining({ status: 'INACTIVE', page: 2 }),
      )
      expect(buttonWithText(wrapper, 'Inativas').attributes('aria-pressed')).toBe('true')
    })

    it('does not rewrite the URL when leaving the list', async () => {
      serve()
      const { wrapper, router } = await mountView(
        WalletListView_,
        'wallets',
        {},
        {},
        '/wallets?status=ALL&page=2',
      )

      await buttonWithText(wrapper, 'Criar').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/wallets/create')
      expect(listing()).toHaveLength(1)
      expect(listing()[0]![0]).toEqual(expect.objectContaining({ status: 'ALL', page: 1 }))
    })
  })

  it('opens the form to create a wallet', async () => {
    const { wrapper, router } = await render()

    await buttonWithText(wrapper, 'Criar').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('wallets.create')
  })

  it('opens the detail of the clicked row', async () => {
    const { wrapper, router } = await render()

    await wrapper.findAll('tbody tr')[0]!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('wallets.detail')
    expect(router.currentRoute.value.params.id).toBe('w-1')
  })

  it('links the name of each wallet to its detail', async () => {
    const { wrapper } = await render()

    const link = wrapper.findAll('tbody tr')[1]!.find('a')

    expect(link.text()).toBe('Cash')
    expect(link.attributes('href')).toBe('/wallets/w-2/detail')
  })

  it('offers only the edition and the removal in the menu of the row', async () => {
    const { wrapper } = await render()

    await wrapper
      .findAll('tbody tr')[0]!
      .find('button[aria-label="Mais ações"]')
      .trigger('keydown', { key: 'Enter' })
    await flushPromises()

    const items = [...document.body.querySelectorAll('[role="menuitem"]')].map((item) =>
      item.textContent?.trim(),
    )
    expect(items).toEqual(['Editar', 'Excluir'])
  })

  it('opens the form to edit a wallet from the menu of its row', async () => {
    const { wrapper, router } = await render()

    await chooseRowAction(wrapper, 1, 'Editar')

    expect(router.currentRoute.value.name).toBe('wallets.update')
    expect(router.currentRoute.value.params.id).toBe('w-2')
  })

  it('lists the wallets as cards on a small screen', async () => {
    useCompactViewport(true)

    const { wrapper } = await render()

    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.findAll('[data-layout="compact"] > div')).toHaveLength(2)
    expect(wrapper.find('[data-layout="compact"]').text()).toContain('1234-5 / 98765-0')
    const emptyCells = wrapper
      .findAll('[data-layout="compact"] > div')[1]!
      .findAll('span')
      .filter((cell) => cell.classes().includes('max-md:hidden'))
    expect(emptyCells.map((cell) => cell.text())).toEqual(['—', '—'])
    expect(
      wrapper.findAll('[data-layout="compact"] [data-slot="badge"]').map((badge) => badge.text()),
    ).toEqual(['Ativa', 'Inativa'])
  })

  describe('removing', () => {
    it('asks first, naming the wallet and what happens to its data, then removes it', async () => {
      const { wrapper } = await render()
      vi.mocked(walletsApi.remove).mockResolvedValue(undefined)
      const dialog = useConfirmDialog()

      await chooseRowAction(wrapper, 0, 'Excluir')

      expect(dialog.state.options.title).toBe('Excluir a carteira “Main”?')
      expect(dialog.state.options.description).toBe('Não dá para desfazer.')
      expect(walletsApi.remove).not.toHaveBeenCalled()

      serve(wallets.slice(1))
      dialog.accept()
      await flushPromises()

      expect(walletsApi.remove).toHaveBeenCalledWith('w-1')
      expect(wrapper.findAll('tbody tr')).toHaveLength(1)
      expect(toast.success).toHaveBeenCalledWith('Carteira excluída', {
        description: '“Main” saiu da lista.',
        duration: 4000,
      })
    })

    it('refreshes the counts of the statuses after removing', async () => {
      const { wrapper } = await render()
      vi.mocked(walletsApi.remove).mockResolvedValue(undefined)
      serve(wallets.slice(1), 1, { active: 3, inactive: 1, total: 4 })
      vi.mocked(walletsApi.counts).mockClear()
      vi.mocked(walletsApi.findAll).mockClear()
      const dialog = useConfirmDialog()

      await chooseRowAction(wrapper, 0, 'Excluir')
      dialog.accept()
      await flushPromises()

      expect(buttonWithText(wrapper, 'Ativas').text()).toBe('Ativas 3')
      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
      expect(walletsApi.findAll).toHaveBeenCalledTimes(1)
    })

    it('keeps the wallet when the removal is not confirmed', async () => {
      const { wrapper } = await render()
      const dialog = useConfirmDialog()

      await chooseRowAction(wrapper, 0, 'Excluir')
      dialog.cancel()
      await flushPromises()

      expect(walletsApi.remove).not.toHaveBeenCalled()
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    })

    it('shows the server error above the table when the removal fails', async () => {
      const { wrapper } = await render()
      vi.mocked(walletsApi.remove).mockRejectedValue(
        problem(400, { error: 'data-integrity-violation' }),
      )
      const dialog = useConfirmDialog()

      await chooseRowAction(wrapper, 0, 'Excluir')
      dialog.accept()
      await flushPromises()

      expect(wrapper.find('[data-slot="server-error"]').text()).toContain(
        'vinculado a outros registros',
      )
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
      expect(toast.success).not.toHaveBeenCalled()
    })
  })

  describe('states', () => {
    it('invites the user to create the first wallet when none exists', async () => {
      const { wrapper, router } = await render([], 0, { active: 0, inactive: 0, total: 0 })

      const state = wrapper.find('[data-state="empty"]')
      expect(state.text()).toContain('Nenhuma carteira cadastrada')
      expect(wrapper.find('table').exists()).toBe(false)

      await state.find('button').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('wallets.create')
    })

    it('says nothing matched the search and clears it', async () => {
      const { wrapper } = await render([], 0)
      await wrapper.find('input').setValue('poupanca')
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await flushPromises()

      const state = wrapper.find('[data-state="no-result"]')
      expect(state.text()).toContain('Nenhuma carteira encontrada para “poupanca”')

      await state.find('button').trigger('click')
      await flushPromises()

      expect(listing().slice(-1)[0]![0]).toEqual(
        expect.objectContaining({ filter: '', status: 'ACTIVE' }),
      )
    })

    it('still treats an unregistered list as empty when the counts cannot be had', async () => {
      vi.mocked(walletsApi.findAll).mockResolvedValue(pageOf([], 0))
      vi.mocked(walletsApi.counts).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(WalletListView_, 'wallets')

      expect(wrapper.find('[data-state="empty"]').exists()).toBe(true)
      expect(wrapper.findAll('[data-slot="status-count"]')).toHaveLength(0)
    })

    it('says nothing matched, not that nothing exists, when counts are unknown and a status is picked', async () => {
      vi.mocked(walletsApi.findAll).mockResolvedValue(pageOf([], 0))
      vi.mocked(walletsApi.counts).mockRejectedValue(problem(500))
      const { wrapper } = await mountView(WalletListView_, 'wallets')

      await buttonWithText(wrapper, 'Inativas').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-state="no-result"]').exists()).toBe(true)
    })

    it('offers to show every wallet when the status alone found none', async () => {
      const { wrapper } = await render([], 0, { active: 0, inactive: 0, total: 2 })

      const state = wrapper.find('[data-state="no-result"]')
      expect(state.text()).toContain('Nenhuma carteira com esses filtros')

      await state.find('button').trigger('click')
      await flushPromises()

      expect(listing().slice(-1)[0]![0]).toEqual(expect.objectContaining({ status: 'ALL' }))
    })

    it('shows the error state with the server message when the listing fails and tries again', async () => {
      vi.mocked(walletsApi.findAll).mockRejectedValue(problem(500))
      const { wrapper } = await mountView(WalletListView_, 'wallets')

      const state = wrapper.find('[data-state="error"]')
      expect(state.text()).toContain('Não foi possível carregar as carteiras')
      expect(state.text()).toContain('O servidor não respondeu. Seus filtros continuam na URL.')
      expect(wrapper.find('table').exists()).toBe(false)

      serve()
      await state.find('button').trigger('click')
      await flushPromises()

      expect(stateOf(wrapper)).toBeUndefined()
      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    })
  })

  describe('the counts of the tabs', () => {
    async function opened(total = wallets.length) {
      const rendered = await render(wallets, total)
      await settle()
      vi.mocked(walletsApi.findAll).mockClear()
      vi.mocked(walletsApi.counts).mockClear()
      return rendered
    }

    it('asks for them once when the list opens, without waiting for the listing', async () => {
      serve()
      vi.mocked(walletsApi.findAll).mockReturnValue(new Promise(() => undefined))

      const { wrapper } = await mountView(WalletListView_, 'wallets')

      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
      expect(walletsApi.findAll).toHaveBeenCalledTimes(1)
      expect(buttonWithText(wrapper, 'Ativas').text()).toBe('Ativas 4')
    })

    it.each([
      ['switching tabs', 'Todas', { status: 'ALL' }],
      ['turning the page', '2', { page: 1 }],
      ['sorting', 'Nome', { sort: 'name,desc' }],
    ])('does not ask for them again when %s', async (_, button, query) => {
      const { wrapper } = await opened(40)

      await buttonWithText(wrapper, button).trigger('click')
      await settle()

      expect(walletsApi.findAll).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(query))
      expect(walletsApi.counts).not.toHaveBeenCalled()
    })

    it('asks for them again when a page turns with a text that was typed and not searched', async () => {
      const { wrapper } = await opened(40)

      await wrapper.find('input').setValue('Mai')
      await buttonWithText(wrapper, '2').trigger('click')
      await settle()

      expect(walletsApi.counts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ status: 'ALL' }),
      )
    })

    it('asks for them once on a search', async () => {
      const { wrapper } = await opened()

      await wrapper.find('input').setValue('Mai')
      await wrapper.find('input').trigger('keydown', { key: 'Enter' })
      await settle()

      expect(walletsApi.findAll).toHaveBeenCalledTimes(1)
      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
    })

    it('asks for them once when the URL changes from outside', async () => {
      serve()
      const { router } = await mountView(WalletListView_, 'wallets', {}, {}, '/wallets')
      await settle()
      vi.mocked(walletsApi.findAll).mockClear()
      vi.mocked(walletsApi.counts).mockClear()

      await router.push('/wallets?filter=Cash')
      await settle()

      expect(walletsApi.findAll).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ filter: 'Cash' }),
      )
      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
    })

    it('asks for them when the listing picks up a text that was typed and not searched', async () => {
      const { wrapper } = await opened()

      await wrapper.find('input').setValue('Mai')
      await buttonWithText(wrapper, 'Nome').trigger('click')
      await settle()

      expect(walletsApi.findAll).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ filter: 'Mai', sort: 'name,desc' }),
      )
      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
    })

    it('asks for them once on a retry of the listing', async () => {
      vi.mocked(walletsApi.findAll).mockRejectedValue(problem(500))
      const { wrapper } = await mountView(WalletListView_, 'wallets')
      serve()
      vi.mocked(walletsApi.counts).mockClear()

      await wrapper.find('[data-state="error"] button').trigger('click')
      await settle()

      expect(walletsApi.counts).toHaveBeenCalledTimes(1)
    })

    it('leaves the tabs without a number, and says nothing, when they cannot be had', async () => {
      serve()
      vi.mocked(walletsApi.counts).mockRejectedValue(problem(500))

      const { wrapper } = await mountView(WalletListView_, 'wallets')
      await settle()

      expect(wrapper.findAll('tbody tr')).toHaveLength(2)
      expect(wrapper.findAll('[data-slot="status-count"]')).toHaveLength(0)
      expect(wrapper.find('[data-slot="server-error"]').exists()).toBe(false)
      expect(toast.error).not.toHaveBeenCalled()
    })
  })

  it('shows the standard bar in a card, with the noun in the footer, the default sort and one Situação header', async () => {
    const { wrapper } = await render()

    expectStandardBar(wrapper, ['Ativas', 'Inativas', 'Todas'])
    expect(wrapper.text()).toMatch(/de \d+ carteiras/)
    expect(wrapper.findAll('th').filter((header) => header.text() === 'Situação')).toHaveLength(1)
    const sorted = wrapper.findAll('th[aria-sort="ascending"]')
    expect(sorted.map((header) => header.text())).toEqual(['Nome'])
    expect(wrapper.findAll('thead svg')).toHaveLength(1)
  })

  it('goes back to the default with Limpar, searching once and cleaning the URL', async () => {
    const { wrapper, router } = await render()

    const query = await expectLimparToDefault(wrapper, router, vi.mocked(walletsApi.findAll), {
      other: 'Todas',
      initial: 'Ativas',
    })
    expect(query.status).toBe('ACTIVE')
  })
})

describe('WalletListView rereading the page after a removal', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.mocked(walletsApi.remove).mockResolvedValue(undefined)
  })

  async function removeFirstRow(location: string, content = wallets) {
    serve(content, 27)
    const rendered = await mountView(WalletListView_, 'wallets', {}, {}, location)
    await settle()
    vi.mocked(walletsApi.findAll).mockClear()
    vi.mocked(walletsApi.counts).mockClear()
    await chooseRowAction(rendered.wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await settle()
    return rendered
  }

  it('reads the same page again, to bring up the record from the next one', async () => {
    await removeFirstRow('/wallets')

    expect(listing()).toHaveLength(1)
    expect(listing()[0]![0].page).toBe(0)
    expect(walletsApi.counts).toHaveBeenCalledTimes(1)
  })

  it('goes back one page when the page it was on is left empty', async () => {
    const { router } = await removeFirstRow('/wallets?page=2', wallets.slice(0, 1))

    expect(listing()).toHaveLength(1)
    expect(listing()[0]![0].page).toBe(0)
    expect(router.currentRoute.value.query).toEqual({})
    expect(walletsApi.counts).toHaveBeenCalledTimes(1)
  })

  it('goes back one page when reading it again brings nothing', async () => {
    serve(wallets, 27)
    const { wrapper, router } = await mountView(
      WalletListView_,
      'wallets',
      {},
      {},
      '/wallets?page=2',
    )
    await settle()
    vi.mocked(walletsApi.findAll).mockClear()
    vi.mocked(walletsApi.findAll).mockResolvedValueOnce(pageOf([], 25))

    await chooseRowAction(wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await settle()

    expect(listing().map(([query]) => query.page)).toEqual([1, 0])
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('stays on the page with the error when reading it again fails', async () => {
    serve(wallets.slice(0, 1), 51)
    const { wrapper, router } = await mountView(
      WalletListView_,
      'wallets',
      {},
      {},
      '/wallets?page=3',
    )
    await settle()
    vi.mocked(walletsApi.findAll).mockClear()
    vi.mocked(walletsApi.findAll).mockRejectedValue(problem(503, {}))

    await chooseRowAction(wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await settle()

    expect(listing().map(([query]) => query.page)).toEqual([1])
    expect(router.currentRoute.value.query).toEqual({ page: '2' })
    expect(stateOf(wrapper)).toBe('error')
    expect(buttonWithText(wrapper, 'Tentar de novo').exists()).toBe(true)
  })

  it('leaves alone the page chosen while the removal was under way', async () => {
    const removal = deferred<void>()
    const chosen = deferred<ReturnType<typeof pageOf<WalletListView>>>()
    vi.mocked(walletsApi.remove).mockReturnValue(removal.promise)
    const { router } = await removeFirstRow('/wallets?page=2', wallets.slice(0, 1))
    vi.mocked(walletsApi.findAll).mockReturnValueOnce(chosen.promise)

    await router.push('/wallets?page=3')
    removal.resolve()
    await settle()
    chosen.resolve(pageOf(wallets, 51))
    await settle()

    expect(listing().map(([query]) => query.page)).toEqual([2, 2])
    expect(router.currentRoute.value.query).toEqual({ page: '3' })
  })

  it('leaves alone the page chosen while the list was being read again', async () => {
    const reread = deferred<ReturnType<typeof pageOf<WalletListView>>>()
    serve(wallets, 51)
    const { wrapper, router } = await mountView(
      WalletListView_,
      'wallets',
      {},
      {},
      '/wallets?page=2',
    )
    await settle()
    vi.mocked(walletsApi.findAll).mockClear()
    vi.mocked(walletsApi.findAll).mockReturnValueOnce(reread.promise)
    vi.mocked(walletsApi.findAll).mockResolvedValueOnce(pageOf([], 25))

    await chooseRowAction(wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await settle()
    await router.push('/wallets?page=3')
    await settle()
    reread.resolve(pageOf(wallets, 51))
    await settle()

    expect(listing().map(([query]) => query.page)).toEqual([1, 2])
    expect(router.currentRoute.value.query).toEqual({ page: '3' })
  })
})

describe('WalletListView after being left', () => {
  it.each(['succeeds', 'fails'])('reads nothing when the removal %s late', async (outcome) => {
    const late = deferred<void>()
    vi.mocked(walletsApi.remove).mockReturnValue(late.promise)
    const { wrapper } = await render()
    await chooseRowAction(wrapper, 0, 'Excluir')
    useConfirmDialog().accept()
    await flushPromises()
    const reads = listing().length
    const failure = problem(500)
    wrapper.unmount()

    if (outcome === 'succeeds') {
      late.resolve()
    } else {
      late.reject(failure)
    }
    await flushPromises()

    expect(listing()).toHaveLength(reads)
    expect(isHandled(failure)).toBe(false)
  })
})
