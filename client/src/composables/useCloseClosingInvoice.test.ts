import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { financialCardsApi } from '@/api/financialLookups'
import { invoicesApi } from '@/api/invoices'
import { useCloseClosingInvoice } from '@/composables/useCloseClosingInvoice'
import { problem } from '@/test/crud'
import { deferred } from '@/test/deferred'
import type { CardView, ClosingInvoiceView, InvoiceView } from '@/types'

vi.mock('@/api/invoices')
vi.mock('@/api/financialLookups')
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>() } }))

const period = { name: 'Novembro', endingAt: '2026-11-30' }

function invoiceOf(id: string): ClosingInvoiceView {
  return {
    id,
    card: { id: `c-${id}`, name: `Cartão ${id}`, lastFourDigits: '1234' },
    status: 'OPEN',
    value: 100,
    purchaseCount: 1,
  }
}

async function confirmCancelAndOpen(next: string) {
  const late = deferred<InvoiceView>()
  vi.mocked(invoicesApi.close).mockReturnValue(late.promise)
  const closing = effectScope().run(() => useCloseClosingInvoice(() => undefined))!
  await closing.open(invoiceOf('i-1'), period)
  const confirmed = closing.confirm()
  closing.close()
  await closing.open(invoiceOf(next), period)
  return { closing, late, confirmed }
}

describe('useCloseClosingInvoice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    vi.mocked(financialCardsApi.findById).mockResolvedValue({ invoicePaymentDay: 10 } as CardView)
  })

  it('keeps the dialog of another invoice open when the cancelled closing succeeds late', async () => {
    const { closing, late, confirmed } = await confirmCancelAndOpen('i-2')

    late.resolve({} as InvoiceView)
    await confirmed

    expect(closing.target.value?.invoice.id).toBe('i-2')
  })

  it('shows the failure of a cancelled closing on the page, not in the next dialog', async () => {
    const { closing, late, confirmed } = await confirmCancelAndOpen('i-2')

    late.reject(problem(500))
    await confirmed

    expect(closing.closeMessages.value).toEqual([])
    expect(closing.messages.value).toEqual([expect.stringMatching(/^Cartão i-1 · Novembro: /)])
  })

  it('closes the dialog opened again for the invoice that was being closed', async () => {
    const { closing, late, confirmed } = await confirmCancelAndOpen('i-1')

    late.resolve({} as InvoiceView)
    await confirmed

    expect(closing.target.value).toBeNull()
  })
})

describe('useCloseClosingInvoice cancelled before the card answers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('keeps the late failure off the page', async () => {
    const late = deferred<CardView>()
    vi.mocked(financialCardsApi.findById).mockReturnValue(late.promise)
    const closing = effectScope().run(() => useCloseClosingInvoice(() => undefined))!
    const opened = closing.open(invoiceOf('i-1'), period)

    closing.close()
    late.reject(problem(500))
    await opened

    expect(closing.messages.value).toEqual([])
  })
})
