import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MovementRequest } from '@/components/compartments/CompartmentMovementDialog.vue'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import type { CompartmentFormValues } from '@/schemas/compartmentSchema'
import { toCompartmentCreateForm, toCompartmentUpdateForm } from '@/schemas/compartmentSchema'
import { useCompartmentsStore } from '@/stores/compartments'
import type {
  CompartmentMovementDirection,
  CompartmentMovementForm,
  CompartmentView,
} from '@/types'
import { formatBare } from '@/utils/money'

interface CompartmentActionsOptions {
  walletId: () => string
  walletName: () => string
  reload: () => Promise<unknown>
  onRemoved?: () => unknown
}

export function useCompartmentActions(options: CompartmentActionsOptions) {
  const { n } = useI18n()
  const store = useCompartmentsStore()
  const { showSuccess } = useNotification()

  const lateErrors = useServerErrors()
  const { answer, stillMounted } = useDialogAnswers(lateErrors)

  let formOpening: object = {}
  const formOpen = ref(false)
  const formTarget = ref<CompartmentView | null>(null)
  const formErrors = useServerErrors()

  const removeTarget = ref<CompartmentView | null>(null)
  const removeErrors = useServerErrors()

  const movementRequest = ref<MovementRequest | null>(null)
  const movementErrors = useServerErrors()

  function findCompartment(id: string): CompartmentView | null {
    return store.compartments.find((compartment) => compartment.id === id) ?? null
  }

  function money(value: number): string {
    return formatBare(n, value)
  }

  function openCreate() {
    formErrors.clear()
    lateErrors.clear()
    formOpening = {}
    formTarget.value = null
    formOpen.value = true
  }

  function openEdit(id: string) {
    formErrors.clear()
    lateErrors.clear()
    formOpening = {}
    formTarget.value = findCompartment(id)
    formOpen.value = true
  }

  function closeForm() {
    formOpen.value = false
  }

  async function submitForm(values: CompartmentFormValues) {
    const target = formTarget.value
    const params = { name: values.name.trim(), wallet: options.walletName() }
    const opening = formOpening
    const isOpen = () => formOpen.value && formOpening === opening
    const done = await answer(
      () =>
        target
          ? store.update(options.walletId(), target.id, toCompartmentUpdateForm(values))
          : store.create(options.walletId(), toCompartmentCreateForm(values)),
      { errors: formErrors, isOpen, about: target?.name ?? params.name },
    )
    if (!done) {
      return
    }
    if (isOpen()) {
      closeForm()
    }
    if (target) {
      showSuccess('compartment.toast.updated', 'compartment.toast.updated-detail', true, params)
    } else {
      showSuccess('compartment.toast.created', 'compartment.toast.created-detail', true, params)
    }
    if (stillMounted()) {
      await options.reload()
    }
  }

  function openRemove(id: string) {
    removeErrors.clear()
    lateErrors.clear()
    removeTarget.value = findCompartment(id)
  }

  function closeRemove() {
    removeTarget.value = null
  }

  async function confirmRemove() {
    const target = removeTarget.value
    if (!target) {
      return
    }
    const wallet = options.walletName()
    const isOpen = () => removeTarget.value?.id === target.id
    const request = { errors: removeErrors, isOpen, about: target.name }
    if (await answer(() => store.remove(options.walletId(), target.id), request)) {
      if (isOpen()) {
        closeRemove()
      }
      showSuccess('compartment.toast.removed', 'compartment.toast.removed-detail', true, {
        name: target.name,
        wallet,
      })
      if (stillMounted()) {
        await (options.onRemoved ?? options.reload)()
      }
    }
  }

  function openMovement(direction: CompartmentMovementDirection, id?: string, value?: number) {
    movementErrors.clear()
    lateErrors.clear()
    movementRequest.value = { direction, compartmentId: id, value }
  }

  function withdrawAll() {
    const target = removeTarget.value
    removeTarget.value = null
    if (target) {
      openMovement('WITHDRAWAL', target.id, target.balance)
    }
  }

  function closeMovement() {
    movementRequest.value = null
  }

  async function move(compartmentId: string, form: CompartmentMovementForm) {
    const target = findCompartment(compartmentId)
    const wallet = options.walletName()
    const opening = movementRequest.value
    const isOpen = () => movementRequest.value === opening
    const request = { errors: movementErrors, isOpen, about: target?.name ?? wallet }
    if (await answer(() => store.move(options.walletId(), compartmentId, form), request)) {
      if (isOpen()) {
        closeMovement()
      }
      const deposit = form.direction === 'DEPOSIT'
      showSuccess(
        deposit ? 'compartment.toast.deposited' : 'compartment.toast.withdrawn',
        deposit ? 'compartment.toast.deposited-detail' : 'compartment.toast.withdrawn-detail',
        true,
        { name: target?.name, amount: money(form.value), wallet },
      )
      if (stillMounted()) {
        await options.reload()
      }
    }
  }

  return {
    formOpen,
    formTarget,
    formErrors,
    removeTarget,
    removeErrors,
    movementRequest,
    movementErrors,
    lateMessages: lateErrors.messages,
    openCreate,
    openEdit,
    closeForm,
    submitForm,
    openRemove,
    closeRemove,
    confirmRemove,
    withdrawAll,
    openMovement,
    closeMovement,
    move,
  }
}
