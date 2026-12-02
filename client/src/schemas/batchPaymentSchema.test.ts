import { describe, expect, it } from 'vitest'
import { batchPaymentSchema, toBatchCommonFields } from '@/schemas/batchPaymentSchema'
import { installZodErrorMap } from '@/schemas/zodErrorMap'

describe('batchPaymentSchema', () => {
  const common = { paidOn: '2026-11-21', via: 'WALLET' as const, wallet: 'w-1', card: null }

  it('accepts a wallet payment and a card payment', async () => {
    expect((await batchPaymentSchema.parse(common)).errors).toEqual([])
    expect(
      (await batchPaymentSchema.parse({ ...common, via: 'CARD', wallet: null, card: 'c-1' }))
        .errors,
    ).toEqual([])
  })

  it('requires the wallet or the card that the way asks for', async () => {
    installZodErrorMap()

    expect((await batchPaymentSchema.parse({ ...common, wallet: '' })).errors).toEqual([
      expect.objectContaining({ path: 'wallet', errors: ['Campo obrigatório'] }),
    ])
    expect((await batchPaymentSchema.parse({ ...common, via: 'CARD' })).errors).toEqual([
      expect.objectContaining({ path: 'card', errors: ['Campo obrigatório'] }),
    ])
  })

  it('keeps only the chosen destination in the request', () => {
    expect(toBatchCommonFields({ ...common, card: 'c-1' })).toEqual({
      wallet: 'w-1',
      paidOn: '2026-11-21',
    })
    expect(toBatchCommonFields({ ...common, via: 'CARD', card: 'c-1' })).toEqual({
      card: 'c-1',
      paidOn: '2026-11-21',
    })
  })
})
