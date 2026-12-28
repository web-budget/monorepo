import { computed, ref } from 'vue'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { useLatestOpening } from '@/composables/useLatestOpening'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import i18n from '@/locales'
import { useInvoicesStore } from '@/stores/invoices'
import type { CardView, FinancialPeriodView, InvoiceView } from '@/types'
import { invoicePaymentDueDate } from '@/utils/invoices'
import { periodMonthName } from '@/utils/periods'

export function useCloseInvoice(onClosed: () => Promise<unknown> | unknown) {
  const store = useInvoicesStore()
  const { showSuccess } = useNotification()
  const { messages, run } = useServerErrors()
  const closeErrors = useServerErrors()
  const stillMounted = useStillMounted()
  const opening = useLatestOpening()

  const target = ref<InvoiceView | null>(null)
  const card = ref<CardView | null>(null)
  const period = ref<FinancialPeriodView | null>(null)

  const dueDate = computed(() =>
    card.value && period.value
      ? invoicePaymentDueDate(period.value.endingAt, card.value.invoicePaymentDay)
      : null,
  )
  const title = computed(() =>
    target.value && period.value
      ? i18n.global.t('credit-card-invoice.close.title', {
          period: periodMonthName(period.value.endingAt, i18n.global.locale.value),
          card: target.value.card.name,
        })
      : '',
  )

  async function open(invoice: InvoiceView) {
    closeErrors.clear()
    target.value = invoice
    card.value = null
    period.value = null
    await run(() =>
      opening.open(
        () =>
          Promise.all([
            financialCardsApi.findById(invoice.card.id),
            financialPeriodsApi.findById(invoice.financialPeriod.id),
          ]),
        ([loadedCard, loadedPeriod]) => {
          card.value = loadedCard
          period.value = loadedPeriod
        },
      ),
    )
  }

  function cancel() {
    opening.discard()
    target.value = null
  }

  async function confirm() {
    const invoice = target.value
    if (!invoice) {
      return
    }
    closeErrors.clear()
    try {
      await store.close(invoice.id)
    } catch (error) {
      if (stillMounted()) {
        const failure = () => Promise.reject(error)
        await (target.value?.id === invoice.id
          ? closeErrors.run(failure)
          : run(failure, `${invoice.card.name} · ${invoice.financialPeriod.name}`))
      }
      return
    }
    if (target.value?.id === invoice.id) {
      target.value = null
    }
    showSuccess(
      'credit-card-invoice.toast.closed',
      'credit-card-invoice.toast.closed-detail',
      true,
      { value: i18n.global.n(invoice.value, 'currency') },
    )
    if (stillMounted()) {
      await onClosed()
    }
  }

  const dialog = computed(() => ({
    open: target.value !== null && card.value !== null && period.value !== null,
    title: title.value,
    purchases: target.value?.purchaseCount ?? 0,
    value: target.value?.value ?? 0,
    dueDate: dueDate.value,
    walletName: card.value?.wallet?.name ?? null,
    loading: store.loading,
    messages: closeErrors.messages.value,
  }))

  return { messages, dialog, open, cancel, confirm }
}
