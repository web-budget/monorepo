import { cardLabel } from '@/utils/invoices'
import { periodLabel } from '@/utils/periods'
import { walletLabel } from '@/utils/walletLabel'

type Translate = (key: string) => string

export function choicesOfCostCenters(costCenters: readonly { id: string; fullName: string }[]) {
  return costCenters.map((costCenter) => ({ value: costCenter.id, label: costCenter.fullName }))
}

export function choicesByName(records: readonly { id: string; name: string }[]) {
  return records.map((record) => ({ value: record.id, label: record.name }))
}

export function choicesOfWallets(
  wallets: readonly (Parameters<typeof walletLabel>[0] & { id: string })[],
) {
  return wallets.map((wallet) => ({ value: wallet.id, label: walletLabel(wallet) }))
}

export function choicesOfCards(
  cards: readonly (Parameters<typeof cardLabel>[0] & { id: string })[],
) {
  return cards.map((card) => ({ value: card.id, label: cardLabel(card) }))
}

export function choicesOfPeriods(
  translate: Translate,
  periods: readonly (Parameters<typeof periodLabel>[1] & { id: string })[],
) {
  return periods.map((period) => ({ value: period.id, label: periodLabel(translate, period) }))
}
