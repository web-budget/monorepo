import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStatementStore } from '@/stores/statement'
import type {
  ReconciliationCompartmentView,
  ReconciliationForm,
  ReconciliationResultView,
  WalletType,
} from '@/types'
import { markHandled } from '@/utils/handledErrors'
import { balanceChangeOf, reconciliationNotice, type BalanceChange } from '@/utils/reconciliation'

export interface ReconcilableWallet {
  id: string
  name: string
  personal: boolean
  balance: number
  freeBalance: number
  compartments: ReconciliationCompartmentView[]
}

export function useReconciliation(reload: () => Promise<unknown>) {
  const { n } = useI18n()
  const statement = useStatementStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)
  const dialogs = usePending().dismissible()
  const target = ref<ReconcilableWallet | null>(null)
  const balanceChange = ref<BalanceChange | null>(null)

  function open(wallet: { id: string; name: string; type: WalletType }) {
    errors.clear()
    lateErrors.clear()
    balanceChange.value = null
    return dialogs
      .open(
        () => statement.findReconciliationBalance(wallet.id),
        (reference) => {
          target.value = {
            id: wallet.id,
            name: wallet.name,
            personal: wallet.type === 'PERSONAL',
            balance: reference.totalBalance,
            freeBalance: reference.freeBalance,
            compartments: reference.compartments,
          }
        },
      )
      .catch(() => undefined)
  }

  function close() {
    dialogs.dismiss()
    target.value = null
  }

  async function reconcile(wallet: ReconcilableWallet, form: ReconciliationForm) {
    balanceChange.value = null
    const isOpen = () => target.value?.id === wallet.id
    let result: ReconciliationResultView | undefined
    let refreshed = false
    const done = await answer(
      async () => {
        try {
          result = await statement.reconcile(wallet.id, form)
        } catch (error) {
          const change = balanceChangeOf(error)
          if (!change || !stillMounted() || !isOpen()) {
            throw error
          }
          markHandled(error)
          showBalanceChange(wallet, change)
          refreshed = true
        }
      },
      { errors, isOpen, about: wallet.name },
    )
    if (!done || refreshed) {
      return
    }
    if (isOpen()) {
      close()
    }
    const notice = reconciliationNotice(result!.reconciliation.difference, wallet.name, n)
    showSuccess('wallet.reconcile.toast.title', notice.detail, true, notice.params)
    if (stillMounted()) {
      await reload()
    }
  }

  function showBalanceChange(wallet: ReconcilableWallet, change: BalanceChange) {
    target.value = {
      ...wallet,
      balance: change.balance,
      freeBalance: change.freeBalance,
      compartments: change.compartments,
    }
    balanceChange.value = change
  }

  return {
    target,
    balanceChange,
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    loading: computed(() => statement.loading),
    open,
    close,
    reconcile,
  }
}
