import { beforeEach, describe, expect, it, vi } from 'vitest'
import { settingsApi } from '@/api/settings'
import { buttonWithText, mountView } from '@/test/crud'
import SettingsView from '@/views/configuration/settings/SettingsView.vue'

vi.mock('@/api/settings')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

async function render(demoModeEnabled: boolean) {
  vi.mocked(settingsApi.find).mockResolvedValue({ reserveMonths: 6 })
  return mountView(
    SettingsView,
    'settings',
    {},
    { auth: { session: { name: 'Maria', email: 'maria@example.com.br', demoModeEnabled } } },
  )
}

describe('SettingsView in demonstration mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('locks the field and the save button', async () => {
    const { wrapper } = await render(true)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeDefined()
    expect(buttonWithText(wrapper, 'Salvar').attributes('disabled')).toBeDefined()
  })

  it('keeps the field editable outside the demonstration', async () => {
    const { wrapper } = await render(false)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
  })
})
