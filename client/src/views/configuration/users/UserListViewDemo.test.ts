import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rolesApi } from '@/api/roles'
import { usersApi } from '@/api/users'
import { mountView, serveListing, settle, useCompactViewport } from '@/test/crud'
import type { UserView } from '@/types'
import UserListView from '@/views/configuration/users/UserListView.vue'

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

const users: UserView[] = [
  {
    id: 'u-1',
    active: true,
    name: 'Administrador',
    email: 'admin@webbudget.com.br',
    defaultLanguage: 'PT_BR',
    authorities: ['ADMINISTRATION'],
    status: 'APPROVED',
    totpEnabled: true,
    authProvider: 'LOCAL',
  },
  {
    id: 'u-2',
    active: true,
    name: 'Carla',
    email: 'carla@example.com',
    defaultLanguage: 'PT_BR',
    authorities: ['FINANCIAL'],
    status: 'APPROVED',
    totpEnabled: true,
    authProvider: 'LOCAL',
  },
]

const ACTIONS = ['Editar', 'Bloquear', 'Redefinir senha', 'Resetar TOTP', 'Excluir']

async function render(demoModeEnabled: boolean) {
  serveListing(vi.mocked(usersApi.findAll), users, users.length, {
    APPROVED: 2,
    PENDING: 0,
    BLOCKED: 0,
    ALL: 2,
  })
  const session = { name: 'Ana', email: 'ana@example.com', status: 'APPROVED', demoModeEnabled }
  return mountView(UserListView, 'users', {}, { auth: { session } })
}

type Wrapper = Awaited<ReturnType<typeof render>>['wrapper']

function rowOf(wrapper: Wrapper, name: string) {
  return wrapper.findAll('tbody tr').find((candidate) => candidate.text().includes(name))!
}

function menuItem(label: string) {
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )!
}

function sheetButton(label: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )!
}

describe('UserListView in demonstration mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(rolesApi.findAll).mockResolvedValue(['ADMINISTRATION', 'FINANCIAL'])
    document.body.replaceChildren()
  })

  it('offers no action on the protected account in the menu', async () => {
    const { wrapper } = await render(true)

    await rowOf(wrapper, 'Administrador')
      .find('button[aria-label="Mais ações"]')
      .trigger('keydown', { key: 'Enter' })
    await flushPromises()
    for (const label of ACTIONS) {
      expect(menuItem(label).getAttribute('data-disabled')).not.toBeNull()
    }
  })

  it('keeps the actions of the other accounts available', async () => {
    const { wrapper } = await render(true)

    await rowOf(wrapper, 'Carla')
      .find('button[aria-label="Mais ações"]')
      .trigger('keydown', { key: 'Enter' })
    await flushPromises()
    for (const label of ACTIONS) {
      expect(menuItem(label).getAttribute('data-disabled')).toBeNull()
    }
  })

  it('treats the administrator account as any other outside the demonstration', async () => {
    const { wrapper } = await render(false)

    await rowOf(wrapper, 'Administrador')
      .find('button[aria-label="Mais ações"]')
      .trigger('keydown', { key: 'Enter' })
    await flushPromises()
    for (const label of ACTIONS) {
      expect(menuItem(label).getAttribute('data-disabled')).toBeNull()
    }
  })

  describe('on a phone', () => {
    beforeEach(() => useCompactViewport(true))
    afterEach(() => useCompactViewport(false))

    it('disables the actions of the protected account in the sheet', async () => {
      const { wrapper } = await render(true)

      const card = wrapper
        .findAll('[data-slot="items-cards"] > div')
        .find((candidate) => candidate.text().includes('Administrador'))!
      await card.find('button[aria-label="Mais ações"]').trigger('click')
      await settle()

      for (const label of ACTIONS) {
        expect(sheetButton(label).disabled).toBe(true)
      }
    })
  })
})
