import { toTypedSchema } from '@/schemas/typedSchema'
import { z } from 'zod'
import { blankToNull, dateTextSchema, optionalNumberSchema } from '@/schemas/fields'
import type {
  MovementCreateForm,
  MovementType,
  MovementUpdateForm,
  MovementView,
  PaymentForm,
} from '@/types'
import { formatLocalDate } from '@/utils/localDate'
import { toCents } from '@/utils/money'

export const PAYMENT_METHODS = ['WALLET', 'CARD'] as const

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const MOVEMENT_TYPES = ['EXPENSE', 'INCOME'] as const

function discountBelowValue(
  values: { discount: number | null },
  value: number | undefined,
  context: z.RefinementCtx,
) {
  if (values.discount !== null && value !== undefined && values.discount >= value) {
    context.addIssue({ code: 'custom', path: ['discount'], params: { i18n: 'discount-too-high' } })
  }
}

export const movementSchema = z
  .object({
    type: z.enum(MOVEMENT_TYPES),
    name: z.string().min(1).max(150),
    value: z.number().positive(),
    dueDate: dateTextSchema.nullish(),
    financialPeriod: z.string().min(1),
    costCenter: z.string().min(1),
    classification: z.string().min(1),
    description: z.string().nullish(),
    paid: z.boolean(),
    paidOn: dateTextSchema.nullish(),
    via: z.enum(PAYMENT_METHODS).default('WALLET'),
    wallet: z.string().nullish(),
    card: z.string().nullish(),
    amountToPay: z.preprocess(
      (value) => (value === null ? undefined : value),
      z.number().min(0).optional(),
    ),
    discount: optionalNumberSchema(z.number().min(0)),
  })
  .superRefine((values, context) => {
    if (!values.paid) {
      return
    }
    const destination = values.type === 'EXPENSE' && values.via === 'CARD' ? 'card' : 'wallet'
    for (const field of ['paidOn', destination] as const) {
      if (!values[field]) {
        context.addIssue({ code: 'custom', path: [field], params: { i18n: 'required' } })
      }
    }
    if (values.amountToPay === undefined) {
      context.addIssue({ code: 'custom', path: ['amountToPay'], params: { i18n: 'required' } })
    } else if (toCents(values.amountToPay) > toCents(values.value)) {
      context.addIssue({
        code: 'custom',
        path: ['amountToPay'],
        params: {
          i18n:
            values.type === 'INCOME' ? 'payment-above-value-receive' : 'payment-above-value-pay',
        },
      })
    }
    discountBelowValue(values, values.value, context)
  })

export const movementFormSchema = toTypedSchema(movementSchema)

export type MovementFormValues = z.infer<typeof movementSchema>

export function movementFormDefaults() {
  return {
    type: 'EXPENSE' as MovementType,
    paid: false,
    paidOn: formatLocalDate(new Date()),
    via: 'WALLET' as PaymentMethod,
  }
}

export function createPaymentSchema(
  movementValue: () => number,
  receiving: () => boolean,
  estimated: () => boolean = () => false,
) {
  return toTypedSchema(
    z
      .object({
        paidOn: dateTextSchema.min(1),
        via: z.enum(PAYMENT_METHODS),
        wallet: z.string().nullish(),
        card: z.string().nullish(),
        amountToPay: z.preprocess(
          (value) => (value === null ? undefined : value),
          z.number().min(0),
        ),
        discount: optionalNumberSchema(z.number().min(0)),
      })
      .superRefine((values, context) => {
        const chosen = values.via === 'CARD' ? 'card' : 'wallet'
        if (!values[chosen]) {
          context.addIssue({ code: 'custom', path: [chosen], params: { i18n: 'required' } })
        }
        if (estimated()) {
          if (toCents(values.amountToPay) === 0) {
            context.addIssue({
              code: 'custom',
              path: ['amountToPay'],
              params: { i18n: 'required' },
            })
          }
          return
        }
        if (toCents(values.amountToPay) > toCents(movementValue())) {
          context.addIssue({
            code: 'custom',
            path: ['amountToPay'],
            params: {
              i18n: receiving() ? 'payment-above-value-receive' : 'payment-above-value-pay',
            },
          })
        }
        discountBelowValue(values, movementValue(), context)
      }),
  )
}

export type PaymentFormValues = {
  paidOn: string
  via?: PaymentMethod
  wallet?: string | null
  card?: string | null
  discount: number | null
}

export function toPaymentForm(values: PaymentFormValues, value?: number): PaymentForm {
  const destination = values.via === 'CARD' ? { card: values.card } : { wallet: values.wallet }
  return {
    ...destination,
    paidOn: values.paidOn,
    discount: values.discount,
    ...(value === undefined ? {} : { value }),
  }
}

export function toMovementCreateForm(values: MovementFormValues): MovementCreateForm {
  return {
    name: values.name,
    type: values.type,
    value: values.value,
    dueDate: blankToNull(values.dueDate),
    financialPeriod: values.financialPeriod,
    costCenter: values.costCenter,
    classification: values.classification,
    description: blankToNull(values.description),
    payment: values.paid
      ? toPaymentForm({
          paidOn: values.paidOn ?? '',
          via: values.type === 'EXPENSE' ? values.via : 'WALLET',
          wallet: values.wallet,
          card: values.card,
          discount: values.discount,
        })
      : null,
  }
}

export function toMovementUpdateForm(values: MovementFormValues): MovementUpdateForm {
  return {
    name: values.name,
    value: values.value,
    dueDate: blankToNull(values.dueDate),
    financialPeriod: values.financialPeriod,
    costCenter: values.costCenter,
    classification: values.classification,
    description: blankToNull(values.description),
  }
}

export function toMovementFormValues(movement: MovementView): Partial<MovementFormValues> {
  return {
    type: movement.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
    name: movement.name,
    value: movement.value,
    dueDate: movement.dueDate,
    financialPeriod: movement.financialPeriod.id,
    costCenter: movement.costCenter?.id,
    classification: movement.classification?.id,
    description: movement.description,
    paid: false,
  }
}
