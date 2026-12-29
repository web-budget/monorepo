import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { toast } from 'vue-sonner'
import App from '@/App.vue'
import { useAccountDialog } from '@/composables/useAccountDialog'
import * as inactivity from '@/composables/useInactivityLogout'
import { useAuthStore } from '@/stores/auth'
import { createTestPlugins } from '@/test/mounting'
import { settle } from '@/test/settle'

const showError = vi.hoisted(() => vi.fn<(title: string, detail: string) => void>())

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ showError }),
}))

const session = {
  name: 'Maria Conceição',
  email: 'maria@exemplo.com.br',
  hasPassword: true,
  googleLinked: false,
  totpEnabled: false,
}

async function mountSignedIn() {
  const { router, plugins } = createTestPlugins({ initialState: { auth: { session } } })
  await router.push('/')
  await router.isReady()
  return mount(App, { attachTo: document.body, global: { plugins } })
}

function accountDialog() {
  return document.body.querySelector('[data-slot="account-dialog"]')
}

describe('App', () => {
  afterEach(() => {
    useAccountDialog().close()
    vi.restoreAllMocks()
    sessionStorage.clear()
    vi.clearAllMocks()
  })

  it('renders the routed page with the notification area and the confirm dialog host', async () => {
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, { global: { plugins } })

    expect(wrapper.text()).toContain('root')
    expect(wrapper.find('section[aria-label^="Avisos"]').exists()).toBe(true)
  })

  it('writes the description of a toast in the text colour of the theme', async () => {
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()
    const wrapper = mount(App, { attachTo: document.body, global: { plugins } })

    toast('Carteira salva', { description: 'Conta corrente atualizada' })

    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-description]')?.classList).toContain(
        'text-popover-foreground!',
      ),
    )
    toast.dismiss()
    wrapper.unmount()
  })

  it('covers the page with the loading state while the session is being restored', async () => {
    const { router, plugins } = createTestPlugins({
      initialState: { auth: { restoringSession: true } },
    })
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, { global: { plugins } })

    expect(wrapper.find('[role="status"][aria-label="Carregando..."]').exists()).toBe(true)
    expect(wrapper.text()).toContain('root')
  })

  it('shows no loading state when the session is not being restored', async () => {
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()

    const wrapper = mount(App, { global: { plugins } })

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('watches the inactivity of the session while it is mounted', async () => {
    const watching = vi.spyOn(inactivity, 'useInactivityLogout')
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()

    mount(App, { global: { plugins } })

    expect(watching).toHaveBeenCalledOnce()
  })

  it('mounts the account dialog only when it is first opened', async () => {
    await mountSignedIn()
    await settle()
    expect(accountDialog()).toBeNull()

    useAccountDialog().show('profile')
    await vi.waitFor(() => expect(accountDialog()).not.toBeNull())

    useAccountDialog().close()
    await settle()
    useAccountDialog().show('security')
    await vi.waitFor(() => expect(accountDialog()).not.toBeNull())
  })

  it('reopens the account dialog after the reload it asked for, and releases the lock', async () => {
    sessionStorage.setItem('webbudget.account-reload', 'security')

    await mountSignedIn()

    await vi.waitFor(() => expect(accountDialog()).not.toBeNull())
    expect(useAccountDialog().tab.value).toBe('security')
    expect(sessionStorage.getItem('webbudget.account-reload')).toBeNull()
  })

  it('does not reopen the account dialog after a reload that lost the session', async () => {
    sessionStorage.setItem('webbudget.account-reload', 'security')
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()

    mount(App, { global: { plugins } })
    await settle()

    expect(useAccountDialog().open.value).toBe(false)
    expect(sessionStorage.getItem('webbudget.account-reload')).toBe('')
  })

  it('opens the account dialog when the browser blocks the storage', async () => {
    for (const operation of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, operation).mockImplementation(() => {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      })
    }
    await mountSignedIn()

    useAccountDialog().show('profile')

    await vi.waitFor(() => expect(accountDialog()).not.toBeNull())
    expect(showError).not.toHaveBeenCalled()
  })

  it('closes the account dialog when the session ends, even before it has loaded', async () => {
    await mountSignedIn()
    const auth = useAuthStore()

    useAccountDialog().show('profile')
    auth.session = { ...auth.session!, name: 'Maria da Silva' }
    await nextTick()
    expect(useAccountDialog().open.value).toBe(true)

    auth.session = null
    await nextTick()

    expect(useAccountDialog().open.value).toBe(false)
  })
})
