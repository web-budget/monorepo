import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { useCompartmentActions } from '@/composables/useCompartmentActions'
import { useGiveBack } from '@/composables/useGiveBack'
import { useLaunchInPeriod } from '@/composables/useLaunchInPeriod'
import { useReadjustValue } from '@/composables/useReadjustValue'
import { useReconciliation } from '@/composables/useReconciliation'
import { useReopenPeriod } from '@/composables/useReopenPeriod'
import { useUserActions } from '@/composables/useUserActions'
import i18n from '@/locales'
import { useCompartmentsStore } from '@/stores/compartments'
import { useFinancialPeriodsStore } from '@/stores/financialPeriods'
import { useRecurringMovementsStore } from '@/stores/recurringMovements'
import { useStatementStore } from '@/stores/statement'
import { useTransfersStore } from '@/stores/transfers'
import { useUsersAdminStore } from '@/stores/usersAdmin'
import { problem } from '@/test/crud'
import { deferred } from '@/test/deferred'
import type { CompartmentView, TransferView, UserView } from '@/types'
import { isHandled } from '@/utils/handledErrors'

vi.mock('@/api/financialPeriods')
vi.mock('@/api/walletBalances')
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>() } }))

interface Running {
  answer: ReturnType<typeof deferred<never>>
  done: Promise<unknown>
  cancel: () => unknown
  openAnother: () => unknown
  dialogMessages: () => string[]
  pageMessages: () => string[]
  anotherIsOpen: () => boolean
  effect: MockInstance | (() => unknown)
  success?: unknown
}

function host<T>(setup: () => T) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/:pathMatch(.*)*', component: { render: () => h('div') } },
      { path: '/transfers/:id', name: 'transfers.detail', component: { render: () => h('div') } },
    ],
  })
  let actions!: T
  const wrapper = mount(
    defineComponent({
      setup() {
        actions = setup()
        return () => h('div')
      },
    }),
    { global: { plugins: [pinia, router, i18n] } },
  )
  return { actions, wrapper, router }
}

const january = { id: 'p-1', name: 'January' }
const february = { id: 'p-2', name: 'February' }
const rent = { id: 'r-1', name: 'Rent', value: 100 }
const water = { id: 'r-2', name: 'Water', value: 50 }
const travel = { id: 'c-1', name: 'Travel', balance: 10 } as CompartmentView
const car = { id: 'c-2', name: 'Car', balance: 20 } as CompartmentView
const transfer = {
  id: 't-1',
  fromWallet: { id: 'w-1', name: 'Bank' },
  toWallet: { id: 'w-2', name: 'Cash' },
} as TransferView
const otherTransfer = { ...transfer, id: 't-2' }
const ann = { id: 'u-1', name: 'Ann' } as UserView
const bob = { id: 'u-2', name: 'Bob' } as UserView

function compartments() {
  const reload = vi.fn<() => Promise<void>>().mockResolvedValue()
  const rendered = host(() =>
    useCompartmentActions({ walletId: () => 'w-1', walletName: () => 'Bank', reload }),
  )
  useCompartmentsStore().compartments = [travel, car]
  return { ...rendered, reload }
}

const scenarios: [
  string,
  string,
  () => Running & { wrapper: ReturnType<typeof host>['wrapper'] },
][] = [
  [
    'reopening a period',
    'January',
    () => {
      const reload = vi.fn<() => void>()
      const { actions, wrapper } = host(() => useReopenPeriod(reload))
      const answer = deferred<never>()
      vi.spyOn(useFinancialPeriodsStore(), 'reopen').mockReturnValue(answer.promise)
      actions.open(january)
      return {
        wrapper,
        answer,
        done: actions.confirm(),
        cancel: actions.close,
        openAnother: () => actions.open(february),
        dialogMessages: () => actions.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.target.value?.id === february.id,
        effect: reload,
      }
    },
  ],
  [
    'readjusting a value',
    'Rent',
    () => {
      const reload = vi.fn<() => void>()
      const { actions, wrapper } = host(() => useReadjustValue(reload))
      const answer = deferred<never>()
      vi.spyOn(useRecurringMovementsStore(), 'readjust').mockReturnValue(answer.promise)
      actions.open(rent)
      return {
        wrapper,
        answer,
        done: actions.confirm(rent, { value: 120, reason: null }),
        cancel: actions.close,
        openAnother: () => actions.open(water),
        dialogMessages: () => actions.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.target.value?.id === water.id,
        effect: reload,
      }
    },
  ],
  [
    'launching in a period',
    'Rent',
    () => {
      vi.mocked(financialPeriodsApi.findAll).mockResolvedValue({
        content: [],
        page: { size: 100, number: 0, totalElements: 0, totalPages: 0 },
      })
      const reload = vi.fn<() => void>()
      const { actions, wrapper } = host(() => useLaunchInPeriod(reload))
      const answer = deferred<never>()
      vi.spyOn(useRecurringMovementsStore(), 'launchExtra').mockReturnValue(answer.promise)
      void actions.open(rent as never)
      return {
        wrapper,
        answer,
        done: actions.confirm(rent as never, { financialPeriod: 'p-1', quantity: 1 }),
        cancel: actions.close,
        openAnother: () => actions.open(water as never),
        dialogMessages: () => actions.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.target.value?.id === water.id,
        effect: reload,
        success: { launched: [], skipped: [] },
      }
    },
  ],
  [
    'giving a transfer back',
    'Bank → Cash',
    () => {
      const reload = vi.fn<() => void>()
      const { actions, wrapper, router } = host(() => useGiveBack(reload))
      const answer = deferred<never>()
      vi.spyOn(useTransfersStore(), 'giveBack').mockReturnValue(answer.promise)
      actions.open(transfer)
      return {
        wrapper,
        answer,
        done: actions.confirm(transfer),
        cancel: actions.close,
        openAnother: () => actions.open(otherTransfer),
        dialogMessages: () => actions.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.target.value?.id === otherTransfer.id,
        effect: vi.spyOn(router, 'push'),
      }
    },
  ],
  [
    'creating a compartment',
    'Trip',
    () => {
      const { actions, wrapper, reload } = compartments()
      const answer = deferred<never>()
      vi.spyOn(useCompartmentsStore(), 'create').mockReturnValue(answer.promise)
      actions.openCreate()
      return {
        wrapper,
        answer,
        done: actions.submitForm({ name: 'Trip' } as never),
        cancel: actions.closeForm,
        openAnother: actions.openCreate,
        dialogMessages: () => actions.formErrors.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.formOpen.value,
        effect: reload,
      }
    },
  ],
  [
    'removing a compartment',
    'Travel',
    () => {
      const { actions, wrapper, reload } = compartments()
      const answer = deferred<never>()
      vi.spyOn(useCompartmentsStore(), 'remove').mockReturnValue(answer.promise)
      actions.openRemove(travel.id)
      return {
        wrapper,
        answer,
        done: actions.confirmRemove(),
        cancel: actions.closeRemove,
        openAnother: () => actions.openRemove(car.id),
        dialogMessages: () => actions.removeErrors.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.removeTarget.value?.id === car.id,
        effect: reload,
      }
    },
  ],
  [
    'moving money of a compartment',
    'Travel',
    () => {
      const { actions, wrapper, reload } = compartments()
      const answer = deferred<never>()
      vi.spyOn(useCompartmentsStore(), 'move').mockReturnValue(answer.promise)
      actions.openMovement('DEPOSIT', travel.id)
      return {
        wrapper,
        answer,
        done: actions.move(travel.id, { direction: 'DEPOSIT', value: 5 } as never),
        cancel: actions.closeMovement,
        openAnother: () => actions.openMovement('DEPOSIT', car.id),
        dialogMessages: () => actions.movementErrors.messages.value,
        pageMessages: () => actions.lateMessages.value,
        anotherIsOpen: () => actions.movementRequest.value?.compartmentId === car.id,
        effect: reload,
      }
    },
  ],
  [
    'approving a user',
    'Ann',
    () => {
      const changed = vi.fn<() => void>()
      const { actions, wrapper } = host(() => useUserActions(changed))
      const answer = deferred<never>()
      const store = useUsersAdminStore()
      vi.spyOn(store, 'findRoles').mockResolvedValue(undefined as never)
      vi.spyOn(store, 'approve').mockReturnValue(answer.promise)
      void actions.openApprove(ann)
      return {
        wrapper,
        answer,
        done: actions.approve(ann, []),
        cancel: actions.closeApprove,
        openAnother: () => actions.openApprove(bob),
        dialogMessages: () => actions.approveMessages.value,
        pageMessages: () => actions.messages.value,
        anotherIsOpen: () => actions.approveTarget.value?.id === bob.id,
        effect: changed,
      }
    },
  ],
]

describe.each(scenarios)('late answers of %s', (_, about, start) => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('puts the failure of a cancelled dialog on the page, under its name', async () => {
    const running = start()
    running.cancel()
    running.openAnother()

    running.answer.reject(problem(500))
    await running.done

    expect(running.dialogMessages()).toEqual([])
    expect(running.pageMessages()).toEqual([expect.stringMatching(new RegExp(`^${about}: `))])
  })

  it('leaves the dialog opened meanwhile open when the cancelled one succeeds', async () => {
    const running = start()
    running.cancel()
    running.openAnother()

    running.answer.resolve(running.success as never)
    await running.done

    expect(running.anotherIsOpen()).toBe(true)
    expect(toast.success).toHaveBeenCalled()
  })

  it('leaves the failure to the general notice after the screen is left', async () => {
    const running = start()
    const failure = problem(500)
    running.wrapper.unmount()

    running.answer.reject(failure)
    await running.done

    expect(isHandled(failure)).toBe(false)
  })

  it('only tells about a success after the screen is left', async () => {
    const running = start()
    running.wrapper.unmount()

    running.answer.resolve(running.success as never)
    await running.done
    await flushPromises()

    expect(toast.success).toHaveBeenCalled()
    expect(running.effect).not.toHaveBeenCalled()
  })
})

describe('a give back confirmed and then cancelled', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['with no dialog open', () => undefined],
    [
      'with another dialog open',
      (actions: ReturnType<typeof useGiveBack>) => actions.open(otherTransfer),
    ],
  ])('reads the screen again %s instead of leaving it', async (_, then) => {
    const reload = vi.fn<() => void>()
    const { actions, router } = host(() => useGiveBack(reload))
    const answer = deferred<string>()
    vi.spyOn(useTransfersStore(), 'giveBack').mockReturnValue(answer.promise)
    const push = vi.spyOn(router, 'push')
    actions.open(transfer)
    const done = actions.confirm(transfer)
    actions.close()
    then(actions)

    answer.resolve('t-9')
    await done

    expect(push).not.toHaveBeenCalled()
    expect(reload).toHaveBeenCalledOnce()
  })
})

describe('late reconciliation answers', () => {
  const balance = { totalBalance: 100, freeBalance: 100, compartments: [] }
  const bank = { id: 'w-1', name: 'Bank', type: 'PERSONAL' as const }
  const cash = { id: 'w-2', name: 'Cash', type: 'PERSONAL' as const }
  const form = { informedBalance: 90 } as never

  beforeEach(() => {
    vi.clearAllMocks()
  })

  async function reconciling() {
    const reload = vi.fn<() => Promise<void>>().mockResolvedValue()
    const rendered = host(() => useReconciliation(reload))
    const store = useStatementStore()
    vi.spyOn(store, 'findReconciliationBalance').mockResolvedValue(balance)
    const answer = deferred<never>()
    vi.spyOn(store, 'reconcile').mockReturnValue(answer.promise)
    await rendered.actions.open(bank)
    const done = rendered.actions.reconcile(rendered.actions.target.value!, form)
    return { ...rendered, answer, done, reload, store }
  }

  const changed = () =>
    problem(409, {
      error: 'reconciliation-balance-changed',
      parameters: { currentBalance: 80, difference: 10 },
    })

  it.each([
    ['the server fails', () => problem(500)],
    ['the balance changed', changed],
  ])('puts the failure on the page when %s after the cancel', async (_, failure) => {
    const { actions, answer, done } = await reconciling()
    actions.close()
    await actions.open(cash)

    answer.reject(failure())
    await done

    expect(actions.target.value?.id).toBe(cash.id)
    expect(actions.balanceChange.value).toBeNull()
    expect(actions.messages.value).toEqual([])
    expect(actions.lateMessages.value).toEqual([expect.stringMatching(/^Bank: /)])
  })

  it('does not reopen the dialog cancelled when the balance changed', async () => {
    const { actions, answer, done } = await reconciling()
    actions.close()

    answer.reject(changed())
    await done

    expect(actions.target.value).toBeNull()
  })

  it('keeps the dialog of another wallet open when the cancelled one succeeds', async () => {
    const { actions, answer, done } = await reconciling()
    actions.close()
    await actions.open(cash)

    answer.resolve({ reconciliation: { difference: 0 } } as never)
    await done

    expect(actions.target.value?.id).toBe(cash.id)
    expect(toast.success).toHaveBeenCalled()
  })

  it('does not reload a screen already left, and leaves the failure to the notice', async () => {
    const succeeded = await reconciling()
    succeeded.wrapper.unmount()
    succeeded.answer.resolve({ reconciliation: { difference: 0 } } as never)
    await succeeded.done

    const failed = await reconciling()
    const failure = changed()
    failed.wrapper.unmount()
    failed.answer.reject(failure)
    await failed.done

    expect(succeeded.reload).not.toHaveBeenCalled()
    expect(isHandled(failure)).toBe(false)
  })

  it('opens nothing when the dialog is closed before the balance is read', async () => {
    const { actions } = host(() => useReconciliation(async () => undefined))
    const slow = deferred<typeof balance>()
    vi.spyOn(useStatementStore(), 'findReconciliationBalance').mockReturnValue(slow.promise)

    const opening = actions.open(bank)
    actions.close()
    slow.resolve(balance)
    await opening

    expect(actions.target.value).toBeNull()
  })

  it('opens only the wallet asked for last', async () => {
    const { actions } = host(() => useReconciliation(async () => undefined))
    const slow = deferred<typeof balance>()
    const store = useStatementStore()
    vi.spyOn(store, 'findReconciliationBalance')
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValue(balance)

    const first = actions.open(bank)
    await actions.open(cash)
    slow.resolve(balance)
    await first

    expect(actions.target.value?.id).toBe(cash.id)
  })
})
