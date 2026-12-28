import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { useAuthStore } from '@/stores/auth'
import { createTestPlugins } from '@/test/mounting'
import { settle } from '@/test/settle'

const showError = vi.hoisted(() => vi.fn<(title: string, detail: string) => void>())
const reload = vi.fn<() => void>()

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ showError }),
}))

vi.mock('@/components/account/AccountDialog.vue', () => {
  throw new TypeError('Failed to fetch dynamically imported module')
})

const session = { name: 'Maria Conceição', email: 'maria@exemplo.com.br' }

async function loadPage() {
  const { router, plugins } = createTestPlugins({ initialState: { auth: { session } } })
  await router.push('/')
  await router.isReady()
  return mount(App, { attachTo: document.body, global: { plugins } })
}

describe('App without the account dialog chunk', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubGlobal('location', { reload })
  })

  afterEach(() => {
    useAccountDialog().close()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('reloads the page once, reopens the dialog and then says the connection failed', async () => {
    const page = await loadPage()
    const dialog = useAccountDialog()

    dialog.show('security')
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce())
    expect(showError).not.toHaveBeenCalled()

    page.unmount()
    dialog.close()
    await loadPage()
    await vi.waitFor(() => expect(showError).toHaveBeenCalledOnce())

    expect(dialog.tab.value).toBe('security')
    expect(dialog.open.value).toBe(false)
    expect(showError).toHaveBeenLastCalledWith(
      'error.connection-failure.title',
      'error.connection-failure.details',
    )

    dialog.show('profile')
    await vi.waitFor(() => expect(showError).toHaveBeenCalledTimes(2))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reopens a dialog that was asked for without a tab', async () => {
    const page = await loadPage()
    const dialog = useAccountDialog()

    dialog.show()
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce())
    page.unmount()

    await loadPage()
    await vi.waitFor(() => expect(showError).toHaveBeenCalledOnce())

    expect(dialog.tab.value).toBeNull()
  })

  it('does not reload a page whose session ended while the dialog was loading', async () => {
    await loadPage()

    useAccountDialog().show('profile')
    useAuthStore().session = null
    await vi.waitFor(() => expect(showError).toHaveBeenCalledOnce())

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reopen anything on a later page load', async () => {
    sessionStorage.setItem('webbudget.account-reload', '')

    await loadPage()
    await settle()

    expect(showError).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })
})
