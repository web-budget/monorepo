import { ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import { movementsApi } from '@/api/movements'
import { useMovementsStore } from '@/stores/movements'
import type { MovementType, MovementView, PaymentForm } from '@/types'

interface MovementTarget {
  id: string
  name: string
  type: MovementType
  value: number
  estimated?: boolean
  invoicePayment?: boolean
  suggestedCard?: string | null
  financialPeriod?: { id: string; name: string }
}

export function useMovementActions(
  reload: () => Promise<unknown> | unknown,
  onValueInformed: (movement: MovementView) => void = () => {},
) {
  const store = useMovementsStore()
  const { showSuccess } = useNotification()
  const { messages, run, clear: clearMessages } = useServerErrors()
  const payErrors = useServerErrors()
  const undoErrors = useServerErrors()
  const informValueErrors = useServerErrors()

  const payTarget = ref<MovementTarget | null>(null)
  const undoTarget = ref<MovementView | null>(null)
  const informValueTarget = ref<MovementTarget | null>(null)
  let informValueOpening = 0
  const stillMounted = useStillMounted()
  const dialogs = usePending().dismissible()

  function openPay(target: MovementTarget) {
    dialogs.dismiss()
    clearMessages()
    payErrors.clear()
    payTarget.value = target
  }

  function closePay() {
    dialogs.dismiss()
    payTarget.value = null
  }

  async function openPayWithSuggestion(target: MovementTarget) {
    await run(() =>
      dialogs.open(
        () => store.suggestedCardOf(target.id),
        (suggestedCard) => openPay({ ...target, suggestedCard }),
      ),
    )
  }

  async function answer(
    action: () => Promise<unknown>,
    isOpen: () => boolean,
    dialogErrors: ReturnType<typeof useServerErrors>,
    about: string,
  ) {
    dialogErrors.clear()
    try {
      await action()
      return true
    } catch (error) {
      if (stillMounted()) {
        const failure = () => Promise.reject(error)
        await (isOpen() ? dialogErrors.run(failure) : run(failure, about))
      }
      return false
    }
  }

  async function pay(target: MovementTarget, form: PaymentForm) {
    let paid: MovementView | undefined
    const isOpen = () => payTarget.value?.id === target.id
    const done = await answer(
      async () => {
        paid = await store.pay(target.id, form)
      },
      isOpen,
      payErrors,
      target.name,
    )
    if (done) {
      if (isOpen()) {
        closePay()
      }
      const income = target.type === 'INCOME'
      const onCard = paid?.payment?.card != null
      showSuccess(
        income ? 'movement.toast.received' : 'movement.toast.paid',
        onCard
          ? 'movement.toast.paid-on-card-detail'
          : income
            ? 'movement.toast.received-detail'
            : 'movement.toast.paid-detail',
        true,
        { wallet: paid?.payment?.wallet?.name, card: paid?.payment?.card?.name },
      )
      if (stillMounted()) {
        await reload()
      }
    }
  }

  function openInformValue(target: MovementTarget) {
    dialogs.dismiss()
    informValueOpening++
    clearMessages()
    informValueErrors.clear()
    informValueTarget.value = target
  }

  function closeInformValue() {
    informValueOpening++
    informValueTarget.value = null
  }

  async function informValue(target: Pick<MovementTarget, 'id'>, value: number) {
    const opening = informValueOpening
    informValueErrors.clear()
    let informed: MovementView
    try {
      informed = await store.informValue(target.id, value)
    } catch (error) {
      if (opening === informValueOpening) {
        await informValueErrors.run(() => Promise.reject(error))
      }
      return
    }
    if (opening === informValueOpening) {
      closeInformValue()
    }
    showSuccess('movement.toast.value-informed')
    onValueInformed(informed)
    if (stillMounted()) {
      await reload()
    }
  }

  async function openUndo(target: Pick<MovementTarget, 'id'>) {
    undoErrors.clear()
    await run(() =>
      dialogs.open(
        () => movementsApi.findById(target.id),
        (movement) => {
          undoTarget.value = movement
        },
      ),
    )
  }

  function closeUndo() {
    dialogs.dismiss()
    undoTarget.value = null
  }

  async function undoPayment(target: MovementView) {
    const isOpen = () => undoTarget.value?.id === target.id
    const done = await answer(() => store.undoPayment(target.id), isOpen, undoErrors, target.name)
    if (done) {
      if (isOpen()) {
        closeUndo()
      }
      showSuccess('movement.toast.payment-undone', 'movement.toast.payment-undone-detail')
      if (stillMounted()) {
        await reload()
      }
    }
  }

  return {
    messages,
    clearMessages,
    payMessages: payErrors.messages,
    undoMessages: undoErrors.messages,
    informValueMessages: informValueErrors.messages,
    payTarget,
    undoTarget,
    informValueTarget,
    openInformValue,
    closeInformValue,
    informValue,
    openPay,
    openPayWithSuggestion,
    closePay,
    pay,
    openUndo,
    closeUndo,
    undoPayment,
  }
}
