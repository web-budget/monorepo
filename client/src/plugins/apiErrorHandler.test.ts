import { createTestingPinia } from '@pinia/testing'
import axios, { AxiosError, CanceledError, type AxiosInstance } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { toApiError } from '@/api/client'
import { installApiErrorHandler } from '@/plugins/apiErrorHandler'
import { markHandled } from '@/utils/handledErrors'
import { useAuthStore } from '@/stores/auth'

const flushToasts = () => new Promise((resolve) => setTimeout(resolve, 0))

vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

type Failure = { status: number; data?: unknown } | 'network' | 'canceled'

function createRouterAt() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/private', component: { render: () => h('div') } },
      {
        path: '/pending-approval',
        name: 'pending-approval',
        meta: { public: true },
        component: { render: () => h('div') },
      },
      {
        path: '/error/forbidden',
        name: '403',
        meta: { public: true },
        component: { render: () => h('div') },
      },
      {
        path: '/login',
        name: 'login',
        meta: { public: true },
        component: { render: () => h('div') },
      },
    ],
  })
}

function createClient(failure: Failure, router: ReturnType<typeof createRouterAt>): AxiosInstance {
  const client = axios.create({
    adapter: (config) => {
      if (failure === 'canceled') {
        return Promise.reject(new CanceledError())
      }
      if (failure === 'network') {
        return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config))
      }
      return Promise.reject(
        new AxiosError('failed', 'ERR_BAD_RESPONSE', config, null, {
          status: failure.status,
          data: failure.data,
          statusText: '',
          headers: {},
          config,
        }),
      )
    },
  })
  client.interceptors.response.use(
    (response) => response,
    (error: unknown) => Promise.reject(toApiError(error)),
  )
  installApiErrorHandler(client, router)
  return client
}

describe('installApiErrorHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createTestingPinia({ createSpy: vi.fn })
  })

  it('shows a warning, not an error, when the server is busy', async () => {
    const client = createClient({ status: 503, data: { error: 'server_busy' } }, createRouterAt())

    await expect(client.post('/auth/session')).rejects.toMatchObject({ status: 503 })
    await flushToasts()

    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith(
      'Servidor ocupado',
      expect.objectContaining({
        description: 'Muitos acessos ao mesmo tempo. Tente de novo em instantes.',
      }),
    )
  })

  it('clears the session and sends an unauthenticated user to the login with the redirect', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const client = createClient({ status: 401 }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 401 })

    expect(useAuthStore().clearSession).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/private')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('expires the session of an authenticated user whose request is answered with a 401', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const auth = useAuthStore()
    auth.session = {
      name: 'Ana',
      email: 'ana@example.com',
      status: 'APPROVED',
      language: 'PT_BR',
      dueDateNotices: true,
      hasPassword: true,
      googleLinked: false,
      totpEnabled: false,
      totpRequired: false,
      demoModeEnabled: false,
      gravatarEnabled: true,
      roles: [],
    }
    const client = createClient({ status: 401, data: { error: 'session-revoked' } }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 401 })

    expect(auth.expireSession).toHaveBeenCalledExactlyOnceWith('expired')
    expect(auth.clearSession).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/private')
  })

  it('leaves a login rate limit to the login screen', async () => {
    const client = createClient(
      { status: 429, data: { error: 'too_many_login_attempts' } },
      createRouterAt(),
    )

    await expect(client.post('/auth/login')).rejects.toMatchObject({ status: 429 })

    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it.each([
    'too_many_registration_attempts',
    'too_many_totp_attempts',
    'too_many_recovery_attempts',
  ])('leaves the %s rate limit to its own step', async (error) => {
    const client = createClient({ status: 429, data: { error } }, createRouterAt())

    await expect(client.post('/auth/x')).rejects.toMatchObject({ status: 429 })

    await flushToasts()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows a toast for a rate limit that comes without an error code', async () => {
    const client = createClient({ status: 429 }, createRouterAt())

    await expect(client.post('/auth/x')).rejects.toMatchObject({ status: 429 })

    await flushToasts()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('still shows a toast for a rate limit no step owns', async () => {
    const client = createClient(
      { status: 429, data: { error: 'something_else' } },
      createRouterAt(),
    )

    await expect(client.post('/auth/x')).rejects.toMatchObject({ status: 429 })

    await flushToasts()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it.each(['invalid-credentials', 'account-disabled', 'invalid_totp_code'])(
    'leaves a login rejected with %s to the login screen',
    async (error) => {
      const router = createRouterAt()
      await router.push('/private')
      const auth = useAuthStore()
      const client = createClient({ status: 401, data: { error } }, router)

      await expect(client.post('/auth/login')).rejects.toMatchObject({ status: 401, error })

      expect(auth.expireSession).not.toHaveBeenCalled()
      expect(auth.clearSession).not.toHaveBeenCalled()
      expect(router.currentRoute.value.fullPath).toBe('/private')
    },
  )

  it('sends the user to the forbidden page when the server refuses the role', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const client = createClient({ status: 403, data: { error: 'forbidden' } }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 403 })

    expect(router.currentRoute.value.name).toBe('403')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('sends a pending account to the approval screen', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const client = createClient({ status: 403, data: { error: 'pending_approval' } }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 403 })

    expect(router.currentRoute.value.name).toBe('pending-approval')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does not navigate again when the approval screen is already open', async () => {
    const router = createRouterAt()
    await router.push('/pending-approval')
    const client = createClient({ status: 403, data: { error: 'pending_approval' } }, router)
    const push = vi.spyOn(router, 'push')

    await expect(client.get('/x')).rejects.toMatchObject({ status: 403 })

    expect(push).not.toHaveBeenCalled()
  })

  it('tells the user when the server rejects the CSRF token', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const client = createClient({ status: 403, data: { error: 'invalid-csrf-token' } }, router)

    await expect(client.post('/x')).rejects.toMatchObject({ status: 403 })

    await flushToasts()
    expect(toast.error).toHaveBeenCalledWith('Requisição não autorizada', expect.anything())
    expect(router.currentRoute.value.fullPath).toBe('/private')
  })

  it('tells the user when the demonstration mode refuses the action', async () => {
    const router = createRouterAt()
    await router.push('/private')
    const client = createClient({ status: 403, data: { error: 'demo_mode' } }, router)

    await expect(client.post('/x')).rejects.toMatchObject({ status: 403 })

    await flushToasts()
    expect(toast.warning).toHaveBeenCalledWith('Indisponível na demonstração', expect.anything())
    expect(router.currentRoute.value.fullPath).toBe('/private')
  })

  it('stays on a public route after a 401', async () => {
    const router = createRouterAt()
    await router.push('/login')
    const client = createClient({ status: 401 }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 401 })

    expect(useAuthStore().clearSession).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('shows no toast for a 403, which is a matter of navigation', async () => {
    const router = createRouterAt()
    const client = createClient({ status: 403 }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 403 })

    await flushToasts()
    expect(toast.warning).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows a warning toast for a not found', async () => {
    const router = createRouterAt()
    const client = createClient({ status: 404 }, router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: 404 })

    await flushToasts()
    expect(toast.warning).toHaveBeenCalledTimes(1)
  })

  it('shows an error toast when the server cannot be reached', async () => {
    const router = createRouterAt()
    const client = createClient('network', router)

    await expect(client.get('/x')).rejects.toMatchObject({ status: null })

    await flushToasts()
    expect(toast.error).toHaveBeenCalledWith(
      'Falha na conexão',
      expect.objectContaining({ description: expect.any(String) }),
    )
  })

  it('does not toast an error the screen already shows', async () => {
    const router = createRouterAt()
    const client = createClient({ status: 409 }, router)

    await client.post('/x').catch((error: unknown) => markHandled(error))

    await flushToasts()
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('stays quiet for a request that opted out with silent', async () => {
    const router = createRouterAt()
    const client = createClient({ status: 500 }, router)

    await expect(client.get('/x', { silent: true })).rejects.toMatchObject({ status: 500 })

    await flushToasts()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('lets a cancelled request through untouched', async () => {
    const router = createRouterAt()
    const client = createClient('canceled', router)

    await expect(client.get('/x')).rejects.toBeInstanceOf(CanceledError)

    await flushToasts()
    expect(toast.error).not.toHaveBeenCalled()
  })
})
