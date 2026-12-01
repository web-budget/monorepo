import type { CardPurchaseListView } from '@/types'
import { normalizeSearchText } from '@/utils/comboboxSearch'

export type PurchaseDimension = 'costCenter' | 'classification'

export const PURCHASE_DIMENSIONS: readonly PurchaseDimension[] = ['costCenter', 'classification']

export interface PurchaseFilters {
  text: string
  costCenter: string
  classification: string
}

export interface PurchaseGroup {
  id: string
  name: string
  count: number
  value: number
  purchases: CardPurchaseListView[]
}

export interface DimensionOption {
  value: string
  label: string
}

const NAME_COLLATOR = new Intl.Collator('pt-BR')

function toCents(value: number): number {
  return Math.round(value * 100)
}

export function sumPurchases(purchases: CardPurchaseListView[]): number {
  return purchases.reduce((total, purchase) => total + toCents(purchase.value), 0) / 100
}

export function filterPurchases(
  purchases: CardPurchaseListView[],
  filters: PurchaseFilters,
  ignored?: PurchaseDimension,
): CardPurchaseListView[] {
  const text = normalizeSearchText(filters.text)
  return purchases.filter(
    (purchase) =>
      normalizeSearchText(purchase.name).includes(text) &&
      PURCHASE_DIMENSIONS.every(
        (dimension) =>
          dimension === ignored ||
          filters[dimension] === '' ||
          purchase[dimension].id === filters[dimension],
      ),
  )
}

export function groupPurchases(
  purchases: CardPurchaseListView[],
  dimension: PurchaseDimension,
): PurchaseGroup[] {
  const groups = new Map<string, PurchaseGroup>()
  for (const purchase of purchases) {
    const { id, name } = purchase[dimension]
    const group = groups.get(id) ?? { id, name, count: 0, value: 0, purchases: [] }
    group.count++
    group.value = (toCents(group.value) + toCents(purchase.value)) / 100
    group.purchases.push(purchase)
    groups.set(id, group)
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      purchases: [...group.purchases].sort((first, second) =>
        second.purchasedOn.localeCompare(first.purchasedOn),
      ),
    }))
    .sort(
      (first, second) =>
        second.value - first.value || NAME_COLLATOR.compare(first.name, second.name),
    )
}

export function subtotalsBy(
  purchases: CardPurchaseListView[],
  filters: PurchaseFilters,
  dimension: PurchaseDimension,
): PurchaseGroup[] {
  return groupPurchases(filterPurchases(purchases, filters, dimension), dimension)
}

export function dimensionOptions(
  purchases: CardPurchaseListView[],
  dimension: PurchaseDimension,
): DimensionOption[] {
  const names = new Map<string, string>()
  for (const purchase of purchases) {
    names.set(purchase[dimension].id, purchase[dimension].name)
  }
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((first, second) => NAME_COLLATOR.compare(first.label, second.label))
}

export function hasPurchaseFilter(filters: PurchaseFilters): boolean {
  return filters.text !== '' || filters.costCenter !== '' || filters.classification !== ''
}
