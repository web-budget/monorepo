import { computed, ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import i18n from '@/locales'
import { useMovementsStore } from '@/stores/movements'
import type { BatchPaymentForm } from '@/types'
import { refusalsOf } from '@/utils/batchPayment'

interface BatchPaymentSummary {
  receiving: boolean
  total: number
  walletName?: string
  cardName?: string
}

export function useBatchPayment(afterPaid: () => Promise<unknown> | unknown) {
  const store = useMovementsStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()

  const open = ref(false)
  const refusals = ref<Record<string, string>>({})
  const refusedCount = computed(() => Object.keys(refusals.value).length)

  function openDialog() {
    errors.clear()
    refusals.value = {}
    open.value = true
  }

  function close() {
    open.value = false
  }

  function dropRefusal(id: string) {
    refusals.value = Object.fromEntries(
      Object.entries(refusals.value).filter(([key]) => key !== id),
    )
  }

  async function payAll(form: BatchPaymentForm, summary: BatchPaymentSummary) {
    refusals.value = {}
    const done = await errors.run(async () => {
      try {
        await store.payAll(form)
      } catch (error) {
        const lines = refusalsOf(error)
        if (lines !== null) {
          refusals.value = Object.fromEntries(lines.map((line) => [line.id, line.error]))
        }
        throw error
      }
    })
    if (!done) {
      if (refusedCount.value > 0) {
        errors.clear()
      }
      return
    }
    close()
    const count = form.movements.length
    const onCard = summary.cardName !== undefined
    showSuccess(
      summary.receiving ? 'movement.toast.received-all' : 'movement.toast.paid-all',
      onCard
        ? 'movement.toast.paid-all-on-card-detail'
        : summary.receiving
          ? 'movement.toast.received-all-detail'
          : 'movement.toast.paid-all-detail',
      true,
      {
        count,
        amount: i18n.global.n(summary.total, 'currency'),
        wallet: summary.walletName,
        card: summary.cardName,
      },
    )
    await afterPaid()
  }

  return {
    open,
    messages: errors.messages,
    refusals,
    refusedCount,
    loading: computed(() => store.loading),
    openDialog,
    close,
    dropRefusal,
    payAll,
  }
}
