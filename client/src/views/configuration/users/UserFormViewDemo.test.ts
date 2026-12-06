import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rolesApi } from '@/api/roles'
import { usersApi } from '@/api/users'
import { buttonWithText, mountView } from '@/test/crud'
import type { UserView } from '@/types'
import UserFormView from '@/views/configuration/users/UserFormView.vue'

vi.mock('@/api/users')
vi.mock('@/api/roles')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const administrator: UserView = {
  id: 'u-1',
  active: true,
  name: 'Administrador',
  email: 'admin@webbudget.com.br',
  defaultLanguage: 'PT_BR',
  authorities: ['ADMINISTRATION'],
  status: 'APPROVED',
  totpEnabled: true,
  authProvider: 'LOCAL',
}

async function render(user: UserView, demoModeEnabled: boolean) {
  vi.mocked(usersApi.findById).mockResolvedValue(user)
  vi.mocked(rolesApi.findAll).mockResolvedValue(['ADMINISTRATION', 'FINANCIAL'])
  const session = { name: 'Ana', email: 'ana@example.com', status: 'APPROVED', demoModeEnabled }
  return mountView(UserFormView, 'users', { id: user.id }, { auth: { session } })
}

describe('UserFormView in demonstration mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('locks the form and every action of the protected account', async () => {
    const { wrapper } = await render(administrator, true)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeDefined()
    expect(buttonWithText(wrapper, 'Salvar').attributes('disabled')).toBeDefined()
    for (const label of ['Redefinir senha', 'Resetar TOTP', 'Bloquear', 'Excluir usuário']) {
      expect(buttonWithText(wrapper, label).attributes('disabled')).toBeDefined()
    }
  })

  it('keeps the form and the actions of the other accounts available', async () => {
    const { wrapper } = await render(
      { ...administrator, id: 'u-2', name: 'Carla', email: 'carla@example.com' },
      true,
    )

    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
    for (const label of ['Redefinir senha', 'Resetar TOTP', 'Bloquear', 'Excluir usuário']) {
      expect(buttonWithText(wrapper, label).attributes('disabled')).toBeUndefined()
    }
  })

  it('treats the administrator account as any other outside the demonstration', async () => {
    const { wrapper } = await render(administrator, false)

    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
    expect(buttonWithText(wrapper, 'Excluir usuário').attributes('disabled')).toBeUndefined()
  })
})
