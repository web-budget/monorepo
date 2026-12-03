import type { UpcomingInvoiceView, WalletBalanceView, WalletType } from '@/types'
import { fromCents, toCents } from '@/utils/money'

export interface UncoveredInvoice {
  invoice: UpcomingInvoiceView
  shortfall: number
}

export interface BalanceGroup {
  type: WalletType
  wallets: WalletBalanceView[]
  subtotal: number
  largest: number
}

export interface BalanceSplit {
  free: number
  compartments: number
}

export interface TypeBand {
  group: BalanceGroup
  share: number
}

export const BALANCE_GROUP_ORDER: readonly WalletType[] = ['BANK_ACCOUNT', 'INVESTMENT', 'PERSONAL']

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
  const balanceInCents = toCents(wallet.currentBalance)
  let accumulatedInCents = 0
  const uncovered: UncoveredInvoice[] = []
  for (const invoice of invoices) {
    const valueInCents = toCents(invoice.value)
    accumulatedInCents += valueInCents
    const missingInCents = Math.min(valueInCents, Math.max(0, accumulatedInCents - balanceInCents))
    if (missingInCents > 0) {
      uncovered.push({ invoice, shortfall: fromCents(missingInCents) })
    }
  }
  return uncovered
}

export function groupBalances(wallets: WalletBalanceView[]): BalanceGroup[] {
  return BALANCE_GROUP_ORDER.flatMap((type) => {
    const members = wallets
      .filter((wallet) => wallet.type === type)
      .sort((first, second) => collator.compare(first.name, second.name))
    if (members.length === 0) {
      return []
    }
    const subtotalInCents = members.reduce((sum, wallet) => sum + toCents(wallet.totalBalance), 0)
    return [
      {
        type,
        wallets: members,
        subtotal: fromCents(subtotalInCents),
        largest: Math.max(...members.map((wallet) => wallet.totalBalance)),
      },
    ]
  })
}

export function rulerWidth(total: number, largest: number): number {
  if (total <= 0 || largest <= 0) {
    return 0
  }
  return Math.min(100, (total / largest) * 100)
}

export function balanceSplit(free: number, compartments: number): BalanceSplit {
  const freePart = Math.max(0, free)
  const compartmentsPart = Math.max(0, compartments)
  const whole = freePart + compartmentsPart
  if (whole === 0) {
    return { free: 0, compartments: 0 }
  }
  return { free: (freePart / whole) * 100, compartments: (compartmentsPart / whole) * 100 }
}

export function typeBands(groups: BalanceGroup[]): TypeBand[] {
  const whole = groups.reduce((sum, group) => sum + Math.max(0, group.subtotal), 0)
  return groups.map((group) => ({
    group,
    share: whole === 0 ? 0 : (Math.max(0, group.subtotal) / whole) * 100,
  }))
}

export function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${day}/${month}`
}

export function formatFullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}
