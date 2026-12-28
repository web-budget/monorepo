import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { financialCardsApi } from '@/api/financialLookups'
import { financialPeriodsApi } from '@/api/financialPeriods'
import { invoicesApi } from '@/api/invoices'
import { useCloseInvoice } from '@/composables/useCloseInvoice'
import { deferred } from '@/test/deferred'
import { problem } from '@/test/crud'
import type { CardView, FinancialPeriodView, InvoiceView } from '@/types'

vi.mock('@/api/invoices')
vi.mock('@/api/financialLookups')
vi.mock('@/api/financialPeriods')
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>() } }))

function invoiceOf(id: string): InvoiceView {
  return {
    id,
    status: 'OPEN',
    value: 100,
    purchaseCount: 1,
    card: { id: `c-${id}`, name: `Cartão ${id}`, lastFourDigits: '1234' },
    financialPeriod: { id: 'p-1', name: 'Novembro', status: 'OPEN', expired: false },
  }
}

function setup() {
  const onClosed = vi.fn<() => void>()
  const scope = effectScope()
  const closing = scope.run(() => useCloseInvoice(onClosed))!
  return { closing, scope, onClosed }
}

async function confirmAndOpenAnother() {
  const late = deferred<InvoiceView>()
  vi.mocked(invoicesApi.close).mockReturnValue(late.promise)
  const context = setup()
  await context.closing.open(invoiceOf('i-1'))
  const confirmed = context.closing.confirm()
  context.closing.cancel()
  await context.closing.open(invoiceOf('i-2'))
  return { ...context, late, confirmed }
}

describe('useCloseInvoice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    vi.mocked(financialCardsApi.findById).mockImplementation((id) =>
      Promise.resolve({ id, invoicePaymentDay: 10 } as CardView),
    )
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue({
      id: 'p-1',
      endingAt: '2026-11-30',
    } as FinancialPeriodView)
  })

  it('keeps the dialog of another invoice open when the cancelled closing succeeds late', async () => {
    const { closing, late, confirmed } = await confirmAndOpenAnother()

    late.resolve({ ...invoiceOf('i-1'), status: 'CLOSED' })
    await confirmed

    expect(closing.dialog.value.open).toBe(true)
    expect(closing.dialog.value.title).toContain('Cartão i-2')
  })

  it('shows the failure of a cancelled closing on the page, not in the next dialog', async () => {
    const { closing, late, confirmed } = await confirmAndOpenAnother()

    late.reject(problem(500))
    await confirmed

    expect(closing.dialog.value.messages).toEqual([])
    expect(closing.messages.value).toEqual([expect.stringMatching(/^Cartão i-1 · Novembro: /)])
  })

  it('does not reload a screen that was left before the answer', async () => {
    const late = deferred<InvoiceView>()
    vi.mocked(invoicesApi.close).mockReturnValue(late.promise)
    const { closing, scope, onClosed } = setup()
    await closing.open(invoiceOf('i-1'))
    const confirmed = closing.confirm()

    scope.stop()
    late.resolve({ ...invoiceOf('i-1'), status: 'CLOSED' })
    await confirmed

    expect(onClosed).not.toHaveBeenCalled()
  })

  it('leaves the card of the invoice opened last when the one before answers late', async () => {
    const late = deferred<CardView>()
    vi.mocked(financialCardsApi.findById).mockImplementation((id) =>
      id === 'c-i-1'
        ? late.promise
        : Promise.resolve({ id, invoicePaymentDay: 10, wallet: { name: 'Certa' } } as CardView),
    )
    const { closing } = setup()
    const first = closing.open(invoiceOf('i-1'))
    await closing.open(invoiceOf('i-2'))

    late.resolve({ id: 'c-i-1', invoicePaymentDay: 1, wallet: { name: 'Errada' } } as CardView)
    await first
    await flushPromises()

    expect(closing.dialog.value.walletName).toBe('Certa')
  })
})

describe('useCloseInvoice cancelled before the card answers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    vi.mocked(financialPeriodsApi.findById).mockResolvedValue({ id: 'p-1' } as FinancialPeriodView)
  })

  it('keeps the late failure off the page', async () => {
    const late = deferred<CardView>()
    vi.mocked(financialCardsApi.findById).mockReturnValue(late.promise)
    const { closing } = setup()
    const opened = closing.open(invoiceOf('i-1'))

    closing.cancel()
    late.reject(problem(500))
    await opened

    expect(closing.messages.value).toEqual([])
  })
})
