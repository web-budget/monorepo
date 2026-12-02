import { ref } from 'vue'
import { invoicesApi } from '@/api/invoices'

export function useOpenInvoices() {
  const missing = ref<string[]>([])
  let latest = 0

  async function hasOpenInvoice(card: string, financialPeriod: string): Promise<boolean> {
    try {
      const page = await invoicesApi.findAll({
        card,
        financialPeriod,
        statuses: ['OPEN'],
        size: 1,
      })
      return page.page.totalElements > 0
    } catch {
      return true
    }
  }

  async function check(card: string | null | undefined, financialPeriods: string[]) {
    const request = ++latest
    if (!card || financialPeriods.length === 0) {
      missing.value = []
      return
    }
    const found = await Promise.all(financialPeriods.map((period) => hasOpenInvoice(card, period)))
    if (request === latest) {
      missing.value = financialPeriods.filter((_, index) => !found[index])
    }
  }

  return { missing, check }
}
