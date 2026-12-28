import { Check, KeyRound, Lock, LockOpen, Pencil, ShieldOff, Trash2 } from 'lucide-vue-next'
import type { Component } from 'vue'
import type { UserView } from '@/types'

export type UserActionId =
  'approve' | 'edit' | 'block' | 'unblock' | 'resetPassword' | 'resetTotp' | 'remove'

export interface UserAction {
  id: UserActionId
  label: string
  icon: Component
  disabled: boolean
}

interface UserActionContext {
  own: boolean
  restricted: boolean
}

export function userActions(user: UserView, { own, restricted }: UserActionContext): UserAction[] {
  const actions: (UserAction | false)[] = [
    user.status === 'PENDING' && {
      id: 'approve',
      label: 'users.approve.shortcut',
      icon: Check,
      disabled: false,
    },
    { id: 'edit', label: 'crud.actions.edit', icon: Pencil, disabled: restricted },
    user.status === 'APPROVED' && {
      id: 'block',
      label: 'users.block.menu',
      icon: Lock,
      disabled: restricted,
    },
    user.status === 'BLOCKED' && {
      id: 'unblock',
      label: 'users.unblock.menu',
      icon: LockOpen,
      disabled: own,
    },
    user.authProvider !== 'GOOGLE' && {
      id: 'resetPassword',
      label: 'users.password.action',
      icon: KeyRound,
      disabled: restricted,
    },
    user.totpEnabled && {
      id: 'resetTotp',
      label: 'users.totp-reset.menu',
      icon: ShieldOff,
      disabled: restricted,
    },
    { id: 'remove', label: 'crud.actions.remove', icon: Trash2, disabled: restricted },
  ]
  return actions.filter((action) => action !== false)
}
