import { computed, ref, watch } from 'vue'
import type { BatchMovement } from '@/utils/batchPayment'
import { notPickableReason, selectionKind, selectionTotal } from '@/utils/batchPayment'
import type { MovementListView } from '@/types'

type SelectableMovement = BatchMovement & Pick<MovementListView, 'status' | 'invoicePayment'>

export function useMovementSelection<T extends SelectableMovement>(rows: () => T[]) {
  const selected = ref<Record<string, T>>({})

  const eligible = computed(() => rows().filter((movement) => notPickableReason(movement) === null))
  const selectedMovements = computed(() => Object.values(selected.value))
  const kind = computed(() => selectionKind(selectedMovements.value))
  const total = computed(() => selectionTotal(selectedMovements.value))
  const expenses = computed(
    () => selectedMovements.value.filter((movement) => movement.type === 'EXPENSE').length,
  )
  const incomes = computed(() => selectedMovements.value.length - expenses.value)
  const allEligible = computed(
    () => eligible.value.length > 0 && eligible.value.every((movement) => isPicked(movement.id)),
  )
  const someEligible = computed(() => eligible.value.some((movement) => isPicked(movement.id)))
  const headerState = computed<boolean | 'indeterminate'>(() =>
    allEligible.value ? true : someEligible.value ? 'indeterminate' : false,
  )

  watch(rows, (current) => {
    const next = { ...selected.value }
    for (const movement of current.filter((row) => row.id in next)) {
      if (notPickableReason(movement) === null) {
        next[movement.id] = movement
      } else {
        delete next[movement.id]
      }
    }
    selected.value = next
  })

  function isPicked(id: string): boolean {
    return id in selected.value
  }

  function toggle(movement: T) {
    if (isPicked(movement.id)) {
      remove(movement.id)
    } else if (notPickableReason(movement) === null) {
      selected.value = { ...selected.value, [movement.id]: movement }
    }
  }

  function toggleAll() {
    const next = { ...selected.value }
    for (const movement of eligible.value) {
      if (allEligible.value) {
        delete next[movement.id]
      } else {
        next[movement.id] = movement
      }
    }
    selected.value = next
  }

  function informed({ id, value, estimated }: Pick<T, 'id' | 'value' | 'estimated'>) {
    const picked = selected.value[id]
    if (picked) {
      selected.value = { ...selected.value, [id]: { ...picked, value, estimated } }
    }
  }

  function remove(id: string) {
    selected.value = Object.fromEntries(
      Object.entries(selected.value).filter(([key]) => key !== id),
    )
  }

  function clear() {
    selected.value = {}
  }

  return {
    selectedMovements,
    eligible,
    kind,
    total,
    expenses,
    incomes,
    headerState,
    isPicked,
    toggle,
    toggleAll,
    informed,
    remove,
    clear,
  }
}
