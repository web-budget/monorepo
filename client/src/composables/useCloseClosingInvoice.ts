import { computed, ref } from 'vue'
import { financialCardsApi } from '@/api/financialLookups'
import { useNotification } from '@/composables/useNotification'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import i18n from '@/locales'
import { usePeriodClosingStore } from '@/stores/periodClosing'
import type { CardView, ClosingInvoiceView } from '@/types'
import { invoicePaymentDueDate } from '@/utils/invoices'

interface ClosablePeriod {
  name: string
  endingAt: string
}

export function useCloseClosingInvoice(reload: () => Promise<unknown> | unknown) {
  const store = usePeriodClosingStore()
  const { showSuccess } = useNotification()
  const { messages, run, clear: clearMessages } = useServerErrors()
  const closeErrors = useServerErrors()
  const stillMounted = useStillMounted()
  const opening = usePending().dismissible()

  const target = ref<{ invoice: ClosingInvoiceView; period: ClosablePeriod } | null>(null)
  const card = ref<CardView | null>(null)
  const purchases = computed(() => target.value?.invoice.purchaseCount ?? 0)

  const dueDate = computed(() =>
    card.value && target.value
      ? invoicePaymentDueDate(target.value.period.endingAt, card.value.invoicePaymentDay)
      : null,
  )

  async function open(invoice: ClosingInvoiceView, period: ClosablePeriod) {
    closeErrors.clear()
    await run(() =>
      opening.open(
        () => financialCardsApi.findById(invoice.card.id),
        (loadedCard) => {
          card.value = loadedCard
          target.value = { invoice, period }
        },
      ),
    )
  }

  function close() {
    opening.dismiss()
    target.value = null
  }

  async function confirm() {
    const current = target.value!
    closeErrors.clear()
    try {
      await store.closeInvoice(current.invoice.id)
    } catch (error) {
      if (stillMounted()) {
        const failure = () => Promise.reject(error)
        await (target.value?.invoice.id === current.invoice.id
          ? closeErrors.run(failure)
          : run(failure, `${current.invoice.card.name} · ${current.period.name}`))
      }
      return
    }
    if (target.value?.invoice.id === current.invoice.id) {
      close()
    }
    showSuccess(
      'credit-card-invoice.toast.closed',
      'credit-card-invoice.toast.closed-detail',
      true,
      { value: i18n.global.n(current.invoice.value, 'currency') },
    )
    if (stillMounted()) {
      await reload()
    }
  }

  return {
    messages,
    clearMessages,
    closeMessages: closeErrors.messages,
    target,
    purchases,
    card,
    dueDate,
    open,
    close,
    confirm,
  }
}
