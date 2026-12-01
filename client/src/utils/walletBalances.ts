import type { UpcomingInvoiceView, WalletBalanceView } from '@/types'

export interface UncoveredInvoice {
  invoice: UpcomingInvoiceView
  shortfall: number
}

export type BalanceSortField = 'name' | 'currentBalance' | 'compartmentsBalance' | 'totalBalance'

export const BALANCE_SORT_FIELDS: BalanceSortField[] = [
  'name',
  'currentBalance',
  'compartmentsBalance',
  'totalBalance',
]

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' })

export function hasShortfall(wallet: Pick<WalletBalanceView, 'upcomingInvoices'>): boolean {
  return (wallet.upcomingInvoices?.shortfall ?? 0) > 0
}

export function uncoveredInvoices(
  wallet: Pick<WalletBalanceView, 'currentBalance' | 'upcomingInvoices'>,
): UncoveredInvoice[] {
  const invoices = [...(wallet.upcomingInvoices?.items ?? [])].sort((first, second) =>
    first.dueDate.localeCompare(second.dueDate),
  )
  let accumulated = 0
  const uncovered: UncoveredInvoice[] = []
  for (const invoice of invoices) {
    accumulated += invoice.value
    const missing = Math.min(invoice.value, Math.max(0, accumulated - wallet.currentBalance))
    if (missing > 0) {
      uncovered.push({ invoice, shortfall: Math.round(missing * 100) / 100 })
    }
  }
  return uncovered
}

export function sortBalances(
  wallets: WalletBalanceView[],
  field: BalanceSortField,
  direction: 'asc' | 'desc',
): WalletBalanceView[] {
  const factor = direction === 'asc' ? 1 : -1
  return [...wallets].sort((first, second) => {
    const result =
      field === 'name'
        ? collator.compare(first.name, second.name)
        : first[field] - second[field] || collator.compare(first.name, second.name)
    return result * factor
  })
}

export function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${day}/${month}`
}

export function formatFullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}
