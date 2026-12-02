import { z } from 'zod'
import { PAYMENT_METHODS } from '@/schemas/movementSchema'
import type { PaymentMethod } from '@/schemas/movementSchema'
import { toTypedSchema } from '@/schemas/typedSchema'
import { dateTextSchema } from '@/schemas/fields'
import type { PaymentForm } from '@/types'

export const batchPaymentSchema = toTypedSchema(
  z
    .object({
      paidOn: dateTextSchema.min(1),
      via: z.enum(PAYMENT_METHODS),
      wallet: z.string().nullish(),
      card: z.string().nullish(),
    })
    .superRefine((values, context) => {
      const chosen = values.via === 'CARD' ? 'card' : 'wallet'
      if (!values[chosen]) {
        context.addIssue({ code: 'custom', path: [chosen], params: { i18n: 'required' } })
      }
    }),
)

export interface BatchPaymentFormValues {
  paidOn: string
  via?: PaymentMethod
  wallet?: string | null
  card?: string | null
}

export function toBatchCommonFields(
  values: BatchPaymentFormValues,
): Pick<PaymentForm, 'wallet' | 'card' | 'paidOn'> {
  return values.via === 'CARD'
    ? { card: values.card, paidOn: values.paidOn }
    : { wallet: values.wallet, paidOn: values.paidOn }
}
