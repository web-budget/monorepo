import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { movementsApi } from '@/api/movements'
import { useMovementActions } from '@/composables/useMovementActions'
import { problem } from '@/test/crud'
import { deferred } from '@/test/deferred'
import type { MovementView } from '@/types'
import { isHandled } from '@/utils/handledErrors'

vi.mock('@/api/movements')
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>() } }))

function movementOf(id: string) {
  return { id, name: `Conta ${id}`, type: 'EXPENSE' as const, value: 100 } as MovementView
}

const form = { wallet: 'w-1', paidOn: '2026-11-21' }

function setup() {
  const reload = vi.fn<() => void>()
  const scope = effectScope()
  const actions = scope.run(() => useMovementActions(reload))!
  return { actions, reload, scope }
}

async function payThenOpenAnother() {
  const late = deferred<MovementView>()
  vi.mocked(movementsApi.pay).mockReturnValue(late.promise)
  const context = setup()
  context.actions.openPay(movementOf('m-1'))
  const paid = context.actions.pay(movementOf('m-1'), form)
  context.actions.closePay()
  context.actions.openPay(movementOf('m-2'))
  return { ...context, late, paid }
}

async function undoThenOpenAnother() {
  const late = deferred<MovementView>()
  vi.mocked(movementsApi.undoPayment).mockReturnValue(late.promise as never)
  vi.mocked(movementsApi.findById).mockImplementation((id) => Promise.resolve(movementOf(id)))
  const context = setup()
  await context.actions.openUndo({ id: 'm-1' })
  const undone = context.actions.undoPayment(movementOf('m-1'))
  context.actions.closeUndo()
  await context.actions.openUndo({ id: 'm-2' })
  return { ...context, late, undone }
}

describe('useMovementActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('keeps the payment dialog of another movement open when the cancelled one succeeds', async () => {
    const { actions, late, paid, reload } = await payThenOpenAnother()

    late.resolve(movementOf('m-1'))
    await paid

    expect(actions.payTarget.value?.id).toBe('m-2')
    expect(toast.success).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
  })

  it('names the movement on the page when the cancelled payment fails', async () => {
    const { actions, late, paid } = await payThenOpenAnother()

    late.reject(problem(500))
    await paid

    expect(actions.payMessages.value).toEqual([])
    expect(actions.messages.value).toEqual([expect.stringMatching(/^Conta m-1: /)])
  })

  it('keeps the undo dialog of another movement open when the cancelled one succeeds', async () => {
    const { actions, late, undone } = await undoThenOpenAnother()

    late.resolve(movementOf('m-1'))
    await undone

    expect(actions.undoTarget.value?.id).toBe('m-2')
  })

  it('names the movement on the page when the cancelled undo fails', async () => {
    const { actions, late, undone } = await undoThenOpenAnother()

    late.reject(problem(500))
    await undone

    expect(actions.undoMessages.value).toEqual([])
    expect(actions.messages.value).toEqual([expect.stringMatching(/^Conta m-1: /)])
  })

  it.each([
    [
      'succeeds',
      (late: ReturnType<typeof deferred<MovementView>>) => late.resolve(movementOf('m-1')),
    ],
    ['fails', (late: ReturnType<typeof deferred<MovementView>>) => late.reject(problem(500))],
  ])('leaves the screen already left alone when the payment %s', async (_, answer) => {
    const late = deferred<MovementView>()
    vi.mocked(movementsApi.pay).mockReturnValue(late.promise)
    const { actions, reload, scope } = setup()
    actions.openPay(movementOf('m-1'))
    const paid = actions.pay(movementOf('m-1'), form)

    scope.stop()
    answer(late)
    await paid

    expect(reload).not.toHaveBeenCalled()
    expect(actions.messages.value).toEqual([])
  })

  it('does not open the payment of a movement whose card arrives after another was opened', async () => {
    const late = deferred<MovementView>()
    vi.mocked(movementsApi.findById).mockReturnValue(late.promise)
    const { actions } = setup()
    const opened = actions.openPayWithSuggestion(movementOf('m-1'))
    actions.openPay(movementOf('m-2'))

    late.resolve(movementOf('m-1'))
    await opened

    expect(actions.payTarget.value?.id).toBe('m-2')
  })

  it('does not open the undo of a movement that answers after the one chosen next', async () => {
    const late = deferred<MovementView>()
    vi.mocked(movementsApi.findById).mockImplementation((id) =>
      id === 'm-1' ? late.promise : Promise.resolve(movementOf(id)),
    )
    const { actions } = setup()
    const first = actions.openUndo({ id: 'm-1' })
    await actions.openUndo({ id: 'm-2' })

    late.resolve(movementOf('m-1'))
    await first

    expect(actions.undoTarget.value?.id).toBe('m-2')
  })

  it('ignores the failure to open a dialog that was superseded', async () => {
    const late = deferred<MovementView>()
    const failure = problem(500)
    vi.mocked(movementsApi.findById).mockImplementation((id) =>
      id === 'm-1' ? late.promise : Promise.resolve(movementOf(id)),
    )
    const { actions } = setup()
    const first = actions.openUndo({ id: 'm-1' })
    await actions.openUndo({ id: 'm-2' })

    late.reject(failure)
    await first

    expect(actions.messages.value).toEqual([])
    expect(isHandled(failure)).toBe(true)
  })
})

describe('useMovementActions late messages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it.each([
    [
      'the payment',
      (actions: ReturnType<typeof setup>['actions']) => actions.openPay(movementOf('m-1')),
    ],
    [
      'the value to inform',
      (actions: ReturnType<typeof setup>['actions']) => actions.openInformValue(movementOf('m-1')),
    ],
  ])('drops them when %s is opened again', async (_, reopen) => {
    const { actions, late, paid } = await payThenOpenAnother()
    late.reject(problem(500))
    await paid
    expect(actions.messages.value).toHaveLength(1)

    reopen(actions)

    expect(actions.messages.value).toEqual([])
  })
})

describe('useMovementActions late value to inform', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it.each([
    ['was cancelled', () => undefined],
    [
      'gave way to the one of another movement',
      (actions: ReturnType<typeof setup>['actions']) => actions.openInformValue(movementOf('m-2')),
    ],
  ])('names the movement on the page when the dialog %s', async (_, then) => {
    const late = deferred<MovementView>()
    vi.mocked(movementsApi.informValue).mockReturnValue(late.promise)
    const { actions } = setup()
    actions.openInformValue(movementOf('m-1'))
    const informed = actions.informValue(movementOf('m-1'), 10)
    actions.closeInformValue()
    then(actions)

    late.reject(problem(500))
    await informed

    expect(actions.informValueMessages.value).toEqual([])
    expect(actions.messages.value).toEqual([expect.stringMatching(/^Conta m-1: /)])
  })
})
