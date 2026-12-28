import { ref } from 'vue'
import { invoicesApi } from '@/api/invoices'
import { usePending } from '@/composables/usePending'
import type { InvoiceView } from '@/types'

export function useOpenInvoice() {
  const missing = ref(false)
  const existing = ref<InvoiceView | null>(null)

  const loadLatest = usePending().latestOnly()

  async function lookUp(
    card: string | null | undefined,
    financialPeriod: string | null | undefined,
  ) {
    const none = { missing: false, existing: null as InvoiceView | null }
    if (!card || !financialPeriod) {
      return none
    }
    try {
      const page = await invoicesApi.findAll({
        card,
        financialPeriod,
        statuses: ['OPEN'],
        size: 1,
      })
      if (page.page.totalElements > 0) {
        return none
      }
      const found = await invoicesApi.findAll({ card, financialPeriod, size: 1 })
      return { missing: true, existing: found.content[0] ?? null }
    } catch {
      return none
    }
  }

  async function check(
    card: string | null | undefined,
    financialPeriod: string | null | undefined,
  ) {
    existing.value = null
    await loadLatest(
      () => lookUp(card, financialPeriod),
      (found) => {
        missing.value = found.missing
        existing.value = found.existing
      },
    )
  }

  function clear() {
    missing.value = false
    existing.value = null
  }

  return { missing, existing, check, clear }
}
