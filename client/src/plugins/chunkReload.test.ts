import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { installChunkReload } from './chunkReload'

const showError = vi.hoisted(() => vi.fn<(title: string, detail: string) => void>())

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ showError }),
}))

const Screen = defineComponent({ render: () => null })
const assign = vi.fn<(url: string) => void>()
const logError = vi.fn<(error: unknown) => void>()
const origin = 'https://budget.test'

function failedLoad() {
  const error = new TypeError('Failed to fetch dynamically imported module')
  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }))
  return Promise.reject(error)
}

function setUp(errorScreen = () => Promise.resolve(Screen)) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Screen },
      { path: '/wallets', component: Screen },
      { path: '/cards', component: failedLoad },
      { path: '/broken', component: () => Promise.reject(new Error('broken guard')) },
      { path: '/error/server-error', name: '500', component: errorScreen },
      { path: '/:pathMatch(.*)*', component: failedLoad },
    ],
  })
  installChunkReload(router)
  return router
}

async function visit(router: ReturnType<typeof setUp>, path: string) {
  await router.push(path).catch(() => undefined)
  await flushPromises()
}

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('location', { assign, origin })
  vi.spyOn(console, 'error').mockImplementation(logError)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('installChunkReload', () => {
  it('reloads at the requested destination when a screen fails to load', async () => {
    const router = setUp()
    await visit(router, '/')

    await visit(router, '/cards?page=2')

    expect(assign).toHaveBeenCalledExactlyOnceWith(`${origin}/cards?page=2`)
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('keeps the reload on the same origin for a path that starts with two slashes', async () => {
    await visit(setUp(), '//evil.example/page')

    expect(assign).toHaveBeenCalledExactlyOnceWith(`${origin}//evil.example/page`)
  })

  it('ignores further failures while the reload is under way', async () => {
    const router = setUp()

    await visit(router, '/cards')
    await visit(router, '/cards')

    expect(assign).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.name).not.toBe('500')
  })

  it('shows the error screen when the screen fails again after the reload', async () => {
    await visit(setUp(), '/cards')
    const reloaded = setUp()

    await visit(reloaded, '/cards')

    expect(assign).toHaveBeenCalledOnce()
    expect(reloaded.currentRoute.value.name).toBe('500')
  })

  it('shows the error notification when the error screen fails to load too', async () => {
    await visit(setUp(), '/cards')

    await visit(setUp(failedLoad), '/cards')

    expect(assign).toHaveBeenCalledOnce()
    expect(showError).toHaveBeenCalledExactlyOnceWith(
      'error.connection-failure.title',
      'error.connection-failure.details',
    )
  })

  it('shows the error screen without reloading when the storage is blocked', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    const router = setUp()
    await visit(router, '/')

    await visit(router, '/cards')

    expect(assign).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('500')
  })

  it('only logs navigation errors that are not about loading a screen', async () => {
    const router = setUp()

    await visit(router, '/broken')

    expect(logError).toHaveBeenCalledExactlyOnceWith(new Error('broken guard'))
    expect(assign).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
  })

  it('reloads again for a later release once a screen has opened', async () => {
    await visit(setUp(), '/cards')
    const reloaded = setUp()
    await visit(reloaded, '/wallets')

    await visit(reloaded, '/cards')

    expect(assign).toHaveBeenCalledTimes(2)
  })

  it('reloads again when a screen opens instead of the pending reload', async () => {
    const router = setUp()
    await visit(router, '/cards')
    await visit(router, '/wallets')

    await visit(router, '/cards')

    expect(assign).toHaveBeenCalledTimes(2)
  })

  it('keeps the lock when a navigation is aborted', async () => {
    await visit(setUp(), '/cards')
    const reloaded = setUp()
    reloaded.beforeEach((to) => to.path !== '/wallets')
    await visit(reloaded, '/wallets')

    await visit(reloaded, '/cards')

    expect(assign).toHaveBeenCalledOnce()
    expect(reloaded.currentRoute.value.name).toBe('500')
  })
})
