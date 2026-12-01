import { describe, expect, it } from 'vitest'
import type { CardPurchaseListView } from '@/types'
import {
  dimensionOptions,
  filterPurchases,
  groupPurchases,
  hasPurchaseFilter,
  subtotalsBy,
  sumPurchases,
  type PurchaseFilters,
} from '@/utils/invoicePurchases'

function purchase(
  id: string,
  name: string,
  value: number,
  purchasedOn: string,
  costCenter: [string, string],
  classification: [string, string],
): CardPurchaseListView {
  return {
    id,
    name,
    value,
    purchasedOn,
    costCenter: { id: costCenter[0], name: costCenter[1], fullName: costCenter[1] },
    classification: { id: classification[0], name: classification[1], type: 'EXPENSE' },
  } as CardPurchaseListView
}

const purchases = [
  purchase('1', 'Posto Rota', 100.1, '2026-11-02', ['cc-car', 'Carro'], ['cl-fuel', 'Combustível']),
  purchase('2', 'Pósto Ipê', 50.2, '2026-11-09', ['cc-car', 'Carro'], ['cl-fuel', 'Combustível']),
  purchase('3', 'Mercado Bom', 300, '2026-11-05', ['cc-home', 'Casa'], ['cl-market', 'Mercado']),
  purchase('4', 'Padaria', 20, '2026-11-07', ['cc-home', 'Casa'], ['cl-market', 'Mercado']),
  purchase('5', 'Oficina', 300, '2026-11-01', ['cc-car', 'Carro'], ['cl-upkeep', 'Manutenção']),
]

const none: PurchaseFilters = { text: '', costCenter: '', classification: '' }

describe('filterPurchases', () => {
  it('keeps everything without filters', () => {
    expect(filterPurchases(purchases, none)).toHaveLength(5)
  })

  it('searches the name ignoring case and accents, in both directions', () => {
    expect(filterPurchases(purchases, { ...none, text: 'posto' }).map(({ id }) => id)).toEqual([
      '1',
      '2',
    ])
    expect(filterPurchases(purchases, { ...none, text: 'PÓSTO' }).map(({ id }) => id)).toEqual([
      '1',
      '2',
    ])
  })

  it('combines the search and both dimensions', () => {
    const filters = { text: 'posto', costCenter: 'cc-car', classification: 'cl-fuel' }

    expect(filterPurchases(purchases, filters)).toHaveLength(2)
    expect(filterPurchases(purchases, { ...filters, classification: 'cl-market' })).toEqual([])
  })

  it('leaves out the ignored dimension only', () => {
    const filters = { text: '', costCenter: 'cc-home', classification: 'cl-fuel' }

    expect(filterPurchases(purchases, filters)).toEqual([])
    expect(filterPurchases(purchases, filters, 'costCenter').map(({ id }) => id)).toEqual([
      '1',
      '2',
    ])
    expect(filterPurchases(purchases, filters, 'classification').map(({ id }) => id)).toEqual([
      '3',
      '4',
    ])
  })
})

describe('groupPurchases', () => {
  it('groups by the dimension, biggest total first, with cents kept exact', () => {
    const groups = groupPurchases(purchases, 'costCenter')

    expect(groups.map(({ name, count, value }) => [name, count, value])).toEqual([
      ['Carro', 3, 450.3],
      ['Casa', 2, 320],
    ])
  })

  it('sorts a group by date, newest first', () => {
    const [car] = groupPurchases(purchases, 'costCenter')

    expect(car!.purchases.map(({ id }) => id)).toEqual(['2', '1', '5'])
  })

  it('orders the groups by total and breaks a tie by name', () => {
    const tied = [
      purchase('a', 'Um', 10, '2026-11-01', ['cc-b', 'Beta'], ['cl-1', 'Um']),
      purchase('b', 'Dois', 10, '2026-11-01', ['cc-a', 'Alfa'], ['cl-1', 'Um']),
    ]

    expect(groupPurchases(tied, 'costCenter').map(({ name }) => name)).toEqual(['Alfa', 'Beta'])
    expect(groupPurchases(purchases, 'classification').map(({ value }) => value)).toEqual([
      320, 300, 150.3,
    ])
  })
})

describe('subtotalsBy', () => {
  it('follows the search and the other dimension but not its own filter', () => {
    const filters = { text: '', costCenter: 'cc-car', classification: 'cl-fuel' }

    expect(
      subtotalsBy(purchases, filters, 'costCenter').map(({ id, count }) => [id, count]),
    ).toEqual([['cc-car', 2]])
    expect(
      subtotalsBy(purchases, filters, 'classification').map(({ id, count }) => [id, count]),
    ).toEqual([
      ['cl-upkeep', 1],
      ['cl-fuel', 2],
    ])
  })
})

describe('dimensionOptions', () => {
  it('lists each value once, in alphabetical order of pt-BR', () => {
    expect(dimensionOptions(purchases, 'classification')).toEqual([
      { value: 'cl-fuel', label: 'Combustível' },
      { value: 'cl-upkeep', label: 'Manutenção' },
      { value: 'cl-market', label: 'Mercado' },
    ])
  })
})

describe('sumPurchases', () => {
  it('adds in cents', () => {
    expect(sumPurchases(purchases.slice(0, 2))).toBe(150.3)
    expect(sumPurchases([])).toBe(0)
  })
})

describe('hasPurchaseFilter', () => {
  it('is true when the search or any dimension is filled', () => {
    expect(hasPurchaseFilter(none)).toBe(false)
    expect(hasPurchaseFilter({ ...none, text: 'a' })).toBe(true)
    expect(hasPurchaseFilter({ ...none, costCenter: 'cc-car' })).toBe(true)
    expect(hasPurchaseFilter({ ...none, classification: 'cl-fuel' })).toBe(true)
  })
})
