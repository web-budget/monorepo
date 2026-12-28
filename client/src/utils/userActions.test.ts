import { describe, expect, it } from 'vitest'
import type { UserView } from '@/types'
import { userActions } from '@/utils/userActions'

function user(overrides: Partial<UserView>): UserView {
  return {
    status: 'APPROVED',
    authProvider: 'LOCAL',
    totpEnabled: false,
    ...overrides,
  } as UserView
}

function ids(overrides: Partial<UserView>) {
  return userActions(user(overrides), { own: false, restricted: false }).map((action) => action.id)
}

describe('userActions', () => {
  it('offers what fits the situation of the account', () => {
    expect(ids({})).toEqual(['edit', 'block', 'resetPassword', 'remove'])
    expect(ids({ status: 'PENDING' })).toEqual(['approve', 'edit', 'resetPassword', 'remove'])
    expect(ids({ status: 'BLOCKED' })).toEqual(['edit', 'unblock', 'resetPassword', 'remove'])
  })

  it('has no password to reset on a Google account and a TOTP to reset only when enabled', () => {
    expect(ids({ authProvider: 'GOOGLE', totpEnabled: true })).toEqual([
      'edit',
      'block',
      'resetTotp',
      'remove',
    ])
  })

  it('disables the restricted actions, and unblocking only on the own account', () => {
    const disabled = (context: { own: boolean; restricted: boolean }) =>
      userActions(user({ status: 'BLOCKED', totpEnabled: true }), context)
        .filter((action) => action.disabled)
        .map((action) => action.id)

    expect(disabled({ own: false, restricted: true })).toEqual([
      'edit',
      'resetPassword',
      'resetTotp',
      'remove',
    ])
    expect(disabled({ own: true, restricted: false })).toEqual(['unblock'])
  })
})
