import { describe, expect, it } from 'vitest'
import {
  choicesOfCards,
  choicesOfCostCenters,
  choicesByName,
  choicesOfPeriods,
  choicesOfWallets,
} from '@/utils/choices'

describe('choices', () => {
  it('labels a cost center with its full path and the other records with their name', () => {
    expect(choicesOfCostCenters([{ id: '1', fullName: 'Casa / Mercado' }])).toEqual([
      { value: '1', label: 'Casa / Mercado' },
    ])
    expect(choicesByName([{ id: '2', name: 'Feira' }])).toEqual([{ value: '2', label: 'Feira' }])
  })

  it('labels wallets and cards the way the rest of the screens do', () => {
    expect(choicesOfCards([{ id: '3', name: 'Azul', lastFourDigits: '1234' }])).toEqual([
      { value: '3', label: 'Azul ••1234' },
    ])
    expect(choicesOfWallets([{ id: '4', name: 'Carteira', bank: null }] as never)[0]?.value).toBe(
      '4',
    )
  })

  it('marks the expired period', () => {
    expect(choicesOfPeriods((key) => key, [{ id: '5', name: 'Maio', expired: true }])).toEqual([
      { value: '5', label: 'Maio · financial-period.status.expired' },
    ])
  })
})
