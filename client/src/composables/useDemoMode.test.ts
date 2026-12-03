import { describe, expect, it } from 'vitest'
import { useDemoMode } from '@/composables/useDemoMode'
import { createTestPlugins } from '@/test/mounting'

function demoModeOf(session: Record<string, unknown> | null) {
  createTestPlugins({ initialState: { auth: { session } } })
  return useDemoMode()
}

describe('useDemoMode', () => {
  it('is on when the session says so', () => {
    expect(demoModeOf({ demoModeEnabled: true }).demoMode.value).toBe(true)
  })

  it('is off when the session says so or there is no session', () => {
    expect(demoModeOf({ demoModeEnabled: false }).demoMode.value).toBe(false)
    expect(demoModeOf(null).demoMode.value).toBe(false)
  })

  it('protects the account of the session only when it is the administrator in the demonstration', () => {
    expect(
      demoModeOf({ demoModeEnabled: true, email: 'admin@webbudget.com.br' }).ownAccountProtected
        .value,
    ).toBe(true)
    expect(
      demoModeOf({ demoModeEnabled: true, email: 'ana@example.com' }).ownAccountProtected.value,
    ).toBe(false)
    expect(demoModeOf(null).ownAccountProtected.value).toBe(false)
  })

  it('protects the administrator account only in the demonstration, ignoring the case', () => {
    const demo = demoModeOf({ demoModeEnabled: true })
    const regular = demoModeOf({ demoModeEnabled: false })

    expect(demo.isProtectedAccount('admin@webbudget.com.br')).toBe(true)
    expect(demo.isProtectedAccount('Admin@WebBudget.com.br')).toBe(true)
    expect(demo.isProtectedAccount('ana@example.com')).toBe(false)
    expect(regular.isProtectedAccount('admin@webbudget.com.br')).toBe(false)
  })
})
