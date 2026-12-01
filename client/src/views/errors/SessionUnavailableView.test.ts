import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { createTestPlugins } from '@/test/mounting'
import SessionUnavailableView from '@/views/errors/SessionUnavailableView.vue'

type Outcome = 'restored' | 'gone' | 'unreachable'

async function render(outcome: Outcome, redirect?: string) {
  const { router, plugins } = createTestPlugins({
    routes: [
      { path: '/login', name: 'login', component: { render: () => h('div') } },
      { path: '/start', name: 'start', component: { render: () => h('div') } },
      { path: '/financial', component: { render: () => h('div') } },
      { path: '/error/session-unavailable', component: { render: () => h('div') } },
    ],
  })
  await router.push({ path: '/error/session-unavailable', query: redirect ? { redirect } : {} })
  await router.isReady()
  const replace = vi.spyOn(router, 'replace')
  const store = useAuthStore()
  vi.mocked(store.restoreSession).mockImplementation(() => {
    if (outcome === 'unreachable') {
      store.sessionUnavailable = true
    }
    return Promise.resolve(outcome === 'restored')
  })
  const wrapper = mount(SessionUnavailableView, { global: { plugins } })
  await flushPromises()
  return { wrapper, replace, store }
}

describe('SessionUnavailableView', () => {
  it('tells the connection failed and offers to try again, without a way to the login', async () => {
    const { wrapper } = await render('unreachable')

    expect(wrapper.find('h1').text()).toBe('Falha na conexão')
    expect(wrapper.text()).toContain('Não foi possível se conectar ao servidor')
    expect(wrapper.find('button').text()).toBe('Tentar de novo')
    expect(wrapper.find('a').exists()).toBe(false)
  })

  describe('when it opens', () => {
    it('goes back to the requested screen when the session is restored', async () => {
      const { replace, store } = await render('restored', '/financial')

      expect(store.restoreSession).toHaveBeenCalledTimes(1)
      expect(replace).toHaveBeenCalledWith('/financial')
    })

    it('goes to the start when the session is restored and there is no safe redirect', async () => {
      const { replace } = await render('restored', 'https://evil.example')

      expect(replace).toHaveBeenCalledWith({ name: 'start' })
    })

    it('goes to the login, keeping the destination, when the server is up and the session is gone', async () => {
      const { replace } = await render('gone', '/financial')

      expect(replace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/financial' } })
    })

    it('goes to the plain login when the session is gone and there was no destination', async () => {
      const { replace } = await render('gone')

      expect(replace).toHaveBeenCalledWith({ name: 'login', query: {} })
    })

    it('stays on the screen when the server is still unreachable', async () => {
      const { wrapper, replace } = await render('unreachable', '/financial')

      expect(replace).not.toHaveBeenCalled()
      expect(wrapper.find('h1').text()).toBe('Falha na conexão')
    })
  })

  describe('when clicking to try again', () => {
    it('goes back to the requested screen once the server answers with the session', async () => {
      const { wrapper, replace, store } = await render('unreachable', '/financial')
      vi.mocked(store.restoreSession).mockResolvedValue(true)

      await wrapper.find('button').trigger('click')
      await flushPromises()

      expect(replace).toHaveBeenCalledWith('/financial')
    })

    it('stays on the screen while the server is still unreachable', async () => {
      const { wrapper, replace } = await render('unreachable', '/financial')

      await wrapper.find('button').trigger('click')
      await flushPromises()

      expect(replace).not.toHaveBeenCalled()
    })
  })
})
