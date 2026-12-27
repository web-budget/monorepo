import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { useMovementSelection } from '@/composables/useMovementSelection'
import type { MovementListView } from '@/types'

function movement(overrides: Partial<MovementListView> = {}): MovementListView {
  return {
    id: 'm-1',
    name: 'Conta de água',
    type: 'EXPENSE',
    value: 100,
    estimated: false,
    dueDate: '2026-11-10',
    status: 'OPEN',
    overdue: false,
    classification: null,
    costCenter: null,
    financialPeriod: { id: 'p-11', name: 'Novembro de 2026', status: 'OPEN', expired: false },
    ...overrides,
  }
}

function setup(rows: MovementListView[]) {
  const list = ref(rows)
  return { list, selection: useMovementSelection(() => list.value) }
}

describe('useMovementSelection', () => {
  const water = movement()
  const power = movement({ id: 'm-2', name: 'Luz', value: 50.5 })
  const salary = movement({ id: 'm-3', name: 'Salário', type: 'INCOME', value: 3000 })
  const paid = movement({ id: 'm-4', status: 'PAID' })
  const invoice = movement({ id: 'm-5', invoicePayment: true })

  it('picks and unpicks a movement, keeping the total and the kind', () => {
    const { selection } = setup([water, power])

    selection.toggle(water)
    selection.toggle(power)
    expect(selection.selectedMovements.value).toHaveLength(2)
    expect(selection.total.value).toBe(150.5)
    expect(selection.kind.value).toBe('EXPENSE')

    selection.toggle(water)
    expect(selection.isPicked('m-1')).toBe(false)
    expect(selection.selectedMovements.value).toHaveLength(1)
  })

  it('refuses a paid movement and an invoice payment', () => {
    const { selection } = setup([paid, invoice])

    selection.toggle(paid)
    selection.toggle(invoice)

    expect(selection.selectedMovements.value).toHaveLength(0)
    expect(selection.eligible.value).toEqual([])
  })

  it('counts the expenses and the incomes of a mixed selection', () => {
    const { selection } = setup([water, salary])

    selection.toggle(water)
    selection.toggle(salary)

    expect(selection.kind.value).toBe('MIXED')
    expect(selection.expenses.value).toBe(1)
    expect(selection.incomes.value).toBe(1)
  })

  it('drives the header checkbox over the eligible rows only', () => {
    const { selection } = setup([water, power, paid])
    expect(selection.headerState.value).toBe(false)

    selection.toggle(water)
    expect(selection.headerState.value).toBe('indeterminate')

    selection.toggleAll()
    expect(selection.headerState.value).toBe(true)
    expect(selection.selectedMovements.value.map(({ id }) => id).sort()).toEqual(['m-1', 'm-2'])

    selection.toggleAll()
    expect(selection.headerState.value).toBe(false)
    expect(selection.selectedMovements.value).toHaveLength(0)
  })

  it('has nothing to check when no row is eligible', () => {
    const { selection } = setup([paid])

    selection.toggleAll()

    expect(selection.headerState.value).toBe(false)
    expect(selection.selectedMovements.value).toHaveLength(0)
  })

  it('keeps the picked movements of other pages and clears them on demand', () => {
    const { list, selection } = setup([water])
    selection.toggle(water)

    list.value = [power]
    selection.toggle(power)
    expect(selection.selectedMovements.value).toHaveLength(2)

    selection.remove('m-1')
    expect(selection.selectedMovements.value.map(({ id }) => id)).toEqual(['m-2'])

    selection.clear()
    expect(selection.selectedMovements.value).toEqual([])
    expect(selection.kind.value).toBeNull()
  })

  it('drops a picked movement that became paid and refreshes the ones that stay', async () => {
    const { list, selection } = setup([water, power])
    selection.toggle(water)
    selection.toggle(power)

    const repriced = movement({ id: 'm-2', name: 'Luz', value: 70 })
    list.value = [movement({ status: 'PAID' }), repriced, salary]
    await nextTick()

    expect(selection.isPicked('m-1')).toBe(false)
    expect(selection.selectedMovements.value).toEqual([repriced])
    expect(selection.isPicked('m-3')).toBe(false)
  })

  it('takes the informed value of a picked movement and ignores one that is not picked', () => {
    const estimate = movement({ estimated: true })
    const { selection } = setup([estimate, power])
    selection.toggle(estimate)

    selection.informed({ id: estimate.id, value: 5000, estimated: false })
    selection.informed({ id: power.id, value: 1, estimated: false })

    expect(selection.selectedMovements.value).toEqual([
      { ...estimate, value: 5000, estimated: false },
    ])
    expect(selection.total.value).toBe(5000)
  })
})
