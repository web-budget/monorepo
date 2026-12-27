import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { createTestPlugins } from '@/test/mounting'

const showError = vi.hoisted(() => vi.fn<(title: string, detail: string) => void>())

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ showError }),
}))

vi.mock('@/components/account/AccountDialog.vue', () => {
  throw new TypeError('Failed to fetch dynamically imported module')
})

describe('App without the account dialog chunk', () => {
  it('says the connection failed, closes and tries again on the next opening', async () => {
    const { router, plugins } = createTestPlugins()
    await router.push('/')
    await router.isReady()
    mount(App, { attachTo: document.body, global: { plugins } })
    const dialog = useAccountDialog()

    dialog.show('profile')
    await vi.waitFor(() => expect(showError).toHaveBeenCalledTimes(1))
    expect(dialog.open.value).toBe(false)

    dialog.show('profile')
    await vi.waitFor(() => expect(showError).toHaveBeenCalledTimes(2))

    expect(showError).toHaveBeenLastCalledWith(
      'error.connection-failure.title',
      'error.connection-failure.details',
    )
  })
})
