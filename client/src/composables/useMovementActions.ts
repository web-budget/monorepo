import { ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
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
  const { messages, run } = useServerErrors()
  const payErrors = useServerErrors()
  const undoErrors = useServerErrors()
  const informValueErrors = useServerErrors()

  const payTarget = ref<MovementTarget | null>(null)
  const undoTarget = ref<MovementView | null>(null)
  const informValueTarget = ref<MovementTarget | null>(null)
  let informValueOpening = 0

  function openPay(target: MovementTarget) {
    payErrors.clear()
    payTarget.value = target
  }

  function closePay() {
    payTarget.value = null
  }

  async function openPayWithSuggestion(target: MovementTarget) {
    await run(async () => {
      openPay({ ...target, suggestedCard: await store.suggestedCardOf(target.id) })
    })
  }

  async function pay(target: MovementTarget, form: PaymentForm) {
    let paid: MovementView | undefined
    const done = await payErrors.run(async () => {
      paid = await store.pay(target.id, form)
    })
    if (done) {
      closePay()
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
      await reload()
    }
  }

  function openInformValue(target: MovementTarget) {
    informValueOpening++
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
    await reload()
  }

  async function openUndo(target: Pick<MovementTarget, 'id'>) {
    undoErrors.clear()
    await run(async () => {
      undoTarget.value = await movementsApi.findById(target.id)
    })
  }

  function closeUndo() {
    undoTarget.value = null
  }

  async function undoPayment(target: MovementView) {
    if (await undoErrors.run(() => store.undoPayment(target.id))) {
      closeUndo()
      showSuccess('movement.toast.payment-undone', 'movement.toast.payment-undone-detail')
      await reload()
    }
  }

  return {
    messages,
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
