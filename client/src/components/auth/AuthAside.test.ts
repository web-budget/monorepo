import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/api/auth'
import AuthAside from '@/components/auth/AuthAside.vue'
import { createTestPlugins } from '@/test/mounting'

vi.mock('@/api/auth', () => ({ authApi: { fetchConfig: vi.fn<() => Promise<unknown>>() } }))

async function render(demoModeEnabled = false) {
  vi.mocked(authApi.fetchConfig).mockResolvedValue({ googleAuthEnabled: false, demoModeEnabled })
  const wrapper = mount(AuthAside, { global: { plugins: createTestPlugins().plugins } })
  await flushPromises()
  return wrapper
}

describe('AuthAside', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the brand, the pitch, the three features and the version', async () => {
    const wrapper = await render()

    expect(wrapper.text()).toContain('webBudget')
    expect(wrapper.find('h2').text()).toBe('Suas contas, passadas a limpo.')
    expect(wrapper.findAll('li')).toHaveLength(3)
    expect(wrapper.text()).toContain('webBudget dev')
    expect(wrapper.text()).not.toContain('demo')
  })

  it('marks the version as the demonstration when the server is in demonstration mode', async () => {
    const wrapper = await render(true)

    expect(wrapper.text()).toContain('webBudget dev · demo')
  })
})
