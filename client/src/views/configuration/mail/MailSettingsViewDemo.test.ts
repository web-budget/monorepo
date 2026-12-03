import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mailSettingsApi } from '@/api/mailSettings'
import { buttonWithText, mountView } from '@/test/crud'
import type { MailSettingsView } from '@/types'
import MailSettingsView_ from '@/views/configuration/mail/MailSettingsView.vue'

vi.mock('@/api/mailSettings')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const SAVED: MailSettingsView = {
  enabled: true,
  configured: true,
  host: 'smtp.example.com.br',
  port: 587,
  security: 'STARTTLS',
  username: 'avisos@example.com.br',
  passwordSet: true,
  passwordStorageAvailable: true,
  fromAddress: 'avisos@example.com.br',
  fromName: 'webBudget',
  replyToAddress: null,
  lastUpdate: '2026-11-27T14:32:00',
}

async function render(demoModeEnabled: boolean) {
  vi.mocked(mailSettingsApi.find).mockResolvedValue(SAVED)
  return mountView(
    MailSettingsView_,
    'mail-settings',
    {},
    { auth: { session: { name: 'Maria', email: 'maria@example.com.br', demoModeEnabled } } },
  )
}

describe('MailSettingsView in demonstration mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('locks the form, the sending switch and the test', async () => {
    const { wrapper } = await render(true)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeDefined()
    expect(buttonWithText(wrapper, 'Salvar').attributes('disabled')).toBeDefined()
    expect(wrapper.find('#mail-enabled').attributes('disabled')).toBeDefined()
    expect(wrapper.find('#mail-test-recipient').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-slot="send-test"]').attributes('disabled')).toBeDefined()
  })

  it('does not suggest the e-mail of the session as the recipient of the test', async () => {
    const { wrapper } = await render(true)

    expect(wrapper.find<HTMLInputElement>('#mail-test-recipient').element.value).toBe('')
  })

  it('leaves everything editable outside the demonstration', async () => {
    const { wrapper } = await render(false)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('#mail-enabled').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('#mail-test-recipient').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-slot="send-test"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find<HTMLInputElement>('#mail-test-recipient').element.value).toBe(
      'maria@example.com.br',
    )
  })
})
