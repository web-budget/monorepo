import { computed, ref } from 'vue'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import i18n from '@/locales'
import { useMovementsStore } from '@/stores/movements'
import type { BatchPaymentForm, BatchPaymentRefusal } from '@/types'
import { refusalsOf } from '@/utils/batchPayment'
import { markHandled } from '@/utils/handledErrors'

interface BatchPaymentSummary {
  receiving: boolean
  total: number
  walletName?: string
  cardName?: string
}

function batchOf(ids: string[]) {
  return [...ids].sort().join()
}

export function useBatchPayment(afterPaid: (paid: string[]) => Promise<unknown> | unknown) {
  const store = useMovementsStore()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const lateErrors = useServerErrors()
  const stillMounted = useStillMounted()
  let openedFor = ''

  const open = ref(false)
  const refusals = ref<Record<string, string>>({})
  const refusedCount = computed(() => Object.keys(refusals.value).length)

  function openDialog(ids: string[]) {
    openedFor = batchOf(ids)
    errors.clear()
    lateErrors.clear()
    refusals.value = {}
    open.value = true
  }

  function close() {
    openedFor = ''
    open.value = false
  }

  function dropRefusal(id: string) {
    refusals.value = Object.fromEntries(
      Object.entries(refusals.value).filter(([key]) => key !== id),
    )
  }

  async function tellLate(error: unknown, count: number, lines: BatchPaymentRefusal[]) {
    const about = i18n.global.t('movement.batch.late', { count }, count)
    if (lines.length > 0) {
      markHandled(error)
      lateErrors.messages.value = [`${about}: ${i18n.global.t('movement.batch.late-refused')}`]
      return
    }
    await lateErrors.run(() => Promise.reject(error), about)
  }

  async function tellFailure(error: unknown, count: number, current: boolean) {
    const lines = refusalsOf(error) ?? []
    if (!current) {
      await tellLate(error, count, lines)
    } else if (lines.length > 0) {
      markHandled(error)
      refusals.value = Object.fromEntries(lines.map((line) => [line.id, line.error]))
    } else {
      await errors.run(() => Promise.reject(error))
    }
  }

  async function payAll(form: BatchPaymentForm, summary: BatchPaymentSummary) {
    refusals.value = {}
    errors.clear()
    const paying = batchOf(form.movements.map(({ id }) => id))
    openedFor = paying
    try {
      await store.payAll(form)
    } catch (error) {
      if (stillMounted()) {
        await tellFailure(error, form.movements.length, paying === openedFor)
      }
      return
    }
    if (paying === openedFor) {
      close()
    }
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
    if (stillMounted()) {
      await afterPaid(form.movements.map((line) => line.id))
    }
  }

  return {
    open,
    messages: errors.messages,
    lateMessages: lateErrors.messages,
    clearLate: lateErrors.clear,
    refusals,
    refusedCount,
    loading: computed(() => store.loading),
    openDialog,
    close,
    dropRefusal,
    payAll,
  }
}
