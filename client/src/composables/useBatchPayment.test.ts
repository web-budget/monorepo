import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api/client'
import { movementsApi } from '@/api/movements'
import { useBatchPayment } from '@/composables/useBatchPayment'
import { problem } from '@/test/crud'
import { deferred } from '@/test/deferred'
import { isHandled } from '@/utils/handledErrors'
import type { BatchPaymentForm } from '@/types'

vi.mock('@/api/movements')
vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn<() => void>(),
    info: vi.fn<() => void>(),
    warning: vi.fn<() => void>(),
    error: vi.fn<() => void>(),
  },
}))

const form: BatchPaymentForm = {
  wallet: 'w-1',
  paidOn: '2026-11-21',
  movements: [
    { id: 'm-1', discount: 0 },
    { id: 'm-2', discount: 5 },
  ],
}

function refused(lines: { id: string; error: string }[]) {
  return new ApiError({ error: 'batch-payment-refused', parameters: { lines } } as never, 422)
}

describe('useBatchPayment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('opens clean and closes', () => {
    const batch = useBatchPayment(vi.fn())

    batch.openDialog(['m-1', 'm-2'])
    expect(batch.open.value).toBe(true)
    expect(batch.refusals.value).toEqual({})
    expect(batch.loading.value).toBe(false)

    batch.close()
    expect(batch.open.value).toBe(false)
  })

  it('pays the batch, closes, announces it and reloads', async () => {
    vi.mocked(movementsApi.payAll).mockResolvedValue([])
    const afterPaid = vi.fn<() => Promise<void>>()
    const batch = useBatchPayment(afterPaid)
    batch.openDialog(['m-1', 'm-2'])

    await batch.payAll(form, { receiving: false, total: 145, walletName: 'Conta corrente' })

    expect(movementsApi.payAll).toHaveBeenCalledWith(form)
    expect(batch.open.value).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('2 pagamentos registrados', {
      description: expect.stringContaining('de Conta corrente, linhas novas no extrato.'),
      duration: expect.any(Number),
    })
    expect(afterPaid).toHaveBeenCalledTimes(1)
  })

  it('announces a receipt batch', async () => {
    vi.mocked(movementsApi.payAll).mockResolvedValue([])
    const batch = useBatchPayment(vi.fn())

    await batch.payAll(
      { ...form, movements: [{ id: 'm-1', discount: 0 }] },
      { receiving: true, total: 1080, walletName: 'Conta corrente' },
    )

    expect(toast.success).toHaveBeenCalledWith('1 recebimento registrado', {
      description: expect.stringContaining('em Conta corrente, linhas novas no extrato.'),
      duration: expect.any(Number),
    })
  })

  it('announces a card batch by the invoice', async () => {
    vi.mocked(movementsApi.payAll).mockResolvedValue([])
    const batch = useBatchPayment(vi.fn())

    await batch.payAll(form, { receiving: false, total: 145, cardName: 'Cartão Azul' })

    expect(toast.success).toHaveBeenCalledWith('2 pagamentos registrados', {
      description: 'Entraram na fatura de Cartão Azul.',
      duration: expect.any(Number),
    })
  })

  it('keeps the dialog open and marks each refused line, without a message or a toast', async () => {
    const error = refused([
      { id: 'm-1', error: 'movement-already-paid' },
      { id: 'm-2', error: 'no-open-invoice' },
    ])
    vi.mocked(movementsApi.payAll).mockRejectedValue(error)
    const afterPaid = vi.fn<() => Promise<void>>()
    const batch = useBatchPayment(afterPaid)
    batch.openDialog(['m-1', 'm-2'])

    await batch.payAll(form, { receiving: false, total: 145, walletName: 'Conta corrente' })

    expect(batch.open.value).toBe(true)
    expect(batch.refusals.value).toEqual({
      'm-1': 'movement-already-paid',
      'm-2': 'no-open-invoice',
    })
    expect(batch.refusedCount.value).toBe(2)
    expect(batch.messages.value).toEqual([])
    expect(isHandled(error)).toBe(true)
    expect(afterPaid).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('forgets a refusal when its line leaves the batch', async () => {
    vi.mocked(movementsApi.payAll).mockRejectedValue(
      refused([
        { id: 'm-1', error: 'movement-already-paid' },
        { id: 'm-2', error: 'no-open-invoice' },
      ]),
    )
    const batch = useBatchPayment(vi.fn())
    await batch.payAll(form, { receiving: false, total: 1 })

    batch.dropRefusal('m-1')

    expect(batch.refusals.value).toEqual({ 'm-2': 'no-open-invoice' })
  })

  it('shows any other error as a message in the dialog', async () => {
    vi.mocked(movementsApi.payAll).mockRejectedValue(
      new ApiError({ error: 'batch-payment-mixed-types' } as never, 400),
    )
    const batch = useBatchPayment(vi.fn())
    batch.openDialog(['m-1', 'm-2'])

    await batch.payAll(form, { receiving: false, total: 1 })

    expect(batch.open.value).toBe(true)
    expect(batch.refusedCount.value).toBe(0)
    expect(batch.messages.value).toEqual(['Não dá para pagar despesas e receitas no mesmo lote.'])
  })

  it('clears the previous refusals when it pays again', async () => {
    vi.mocked(movementsApi.payAll)
      .mockRejectedValueOnce(refused([{ id: 'm-1', error: 'movement-already-paid' }]))
      .mockResolvedValueOnce([])
    const batch = useBatchPayment(vi.fn())

    await batch.payAll(form, { receiving: false, total: 1, walletName: 'Conta corrente' })
    await batch.payAll(form, { receiving: false, total: 1, walletName: 'Conta corrente' })

    expect(batch.refusals.value).toEqual({})
    expect(batch.open.value).toBe(false)
  })
})

describe('useBatchPayment answers that arrive late', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('takes a dialog with a line that was not paid for another batch', async () => {
    const late = deferred<never[]>()
    vi.mocked(movementsApi.payAll).mockReturnValue(late.promise)
    const batch = useBatchPayment(vi.fn())
    batch.openDialog(['m-1', 'm-2'])
    const paid = batch.payAll(
      { ...form, movements: [{ id: 'm-1', discount: 0 }] },
      { receiving: false, total: 100, walletName: 'Conta' },
    )
    batch.close()
    batch.openDialog(['m-1', 'm-2'])

    late.resolve([])
    await paid

    expect(batch.open.value).toBe(true)
  })

  function payThenReopen(afterPaid: (ids: string[]) => void = () => undefined, reopened = ['m-3']) {
    const late = deferred<never[]>()
    vi.mocked(movementsApi.payAll).mockReturnValue(late.promise)
    const scope = effectScope()
    const batch = scope.run(() => useBatchPayment(afterPaid))!
    batch.openDialog(['m-1', 'm-2'])
    const paid = batch.payAll(form, { receiving: false, total: 145, walletName: 'Conta' })
    batch.close()
    batch.openDialog(reopened)
    return { batch, late, paid, scope }
  }

  it('closes the dialog reopened for the same movements when the batch is paid', async () => {
    const { batch, late, paid } = payThenReopen(undefined, ['m-2', 'm-1'])

    late.resolve([])
    await paid

    expect(batch.open.value).toBe(false)
  })

  it('shows the refusals in the dialog reopened for the same movements', async () => {
    const { batch, late, paid } = payThenReopen(undefined, ['m-1', 'm-2'])

    late.reject(refused([{ id: 'm-1', error: 'movement-already-paid' }]))
    await paid

    expect(batch.refusals.value).toEqual({ 'm-1': 'movement-already-paid' })
    expect(batch.lateMessages.value).toEqual([])
  })

  it('keeps the reopened dialog and hands over the paid movements', async () => {
    const afterPaid = vi.fn<(ids: string[]) => void>()
    const { batch, late, paid } = payThenReopen(afterPaid)

    late.resolve([])
    await paid

    expect(batch.open.value).toBe(true)
    expect(afterPaid).toHaveBeenCalledWith(['m-1', 'm-2'])
  })

  it.each([
    ['is refused', () => refused([{ id: 'm-1', error: 'movement-already-paid' }])],
    ['fails', () => problem(500)],
  ])('tells on the page which batch %s, leaving the reopened dialog alone', async (_, failure) => {
    const { batch, late, paid } = payThenReopen()

    late.reject(failure())
    await paid

    expect(batch.messages.value).toEqual([])
    expect(batch.refusals.value).toEqual({})
    expect(batch.lateMessages.value).toEqual([
      expect.stringMatching(/^Pagamento em lote de 2 movimentos: /),
    ])
  })

  it.each([
    ['succeeds', (late: ReturnType<typeof deferred<never[]>>) => late.resolve([])],
    ['fails', (late: ReturnType<typeof deferred<never[]>>) => late.reject(problem(500))],
  ])('leaves the screen already left alone when the batch %s', async (_, answer) => {
    const afterPaid = vi.fn<(ids: string[]) => void>()
    const { batch, late, paid, scope } = payThenReopen(afterPaid)

    scope.stop()
    answer(late)
    await paid

    expect(afterPaid).not.toHaveBeenCalled()
    expect(batch.lateMessages.value).toEqual([])
  })
})
