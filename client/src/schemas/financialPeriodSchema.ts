import { toTypedSchema } from '@/schemas/typedSchema'
import { z } from 'zod'
import { dateTextSchema, isoDateSchema, optionalNumberSchema } from '@/schemas/fields'
import type {
  FinancialPeriodCreateForm,
  FinancialPeriodUpdateForm,
  FinancialPeriodView,
} from '@/types'

export const financialPeriodSchema = z
  .object({
    name: z.string().min(3).max(150),
    startingAt: dateTextSchema.min(1),
    endingAt: dateTextSchema.min(1),
    revenuesGoal: optionalNumberSchema(),
    expensesGoal: optionalNumberSchema(),
  })
  .superRefine((values, context) => {
    const bothDates = [values.startingAt, values.endingAt].every(
      (value) => isoDateSchema.safeParse(value).success,
    )
    if (bothDates && values.endingAt < values.startingAt) {
      context.addIssue({
        code: 'custom',
        path: ['endingAt'],
        params: { i18n: 'end-before-start' },
      })
    }
  })

export const financialPeriodFormSchema = toTypedSchema(financialPeriodSchema)

export type FinancialPeriodFormValues = z.infer<typeof financialPeriodSchema>

export function toFinancialPeriodCreateForm(
  values: FinancialPeriodFormValues,
): FinancialPeriodCreateForm {
  return {
    name: values.name,
    startingAt: values.startingAt,
    endingAt: values.endingAt,
    revenuesGoal: values.revenuesGoal,
    expensesGoal: values.expensesGoal,
  }
}

export function toFinancialPeriodUpdateForm(
  values: FinancialPeriodFormValues,
): FinancialPeriodUpdateForm {
  return {
    name: values.name,
    revenuesGoal: values.revenuesGoal,
    expensesGoal: values.expensesGoal,
  }
}

export function toFinancialPeriodFormValues(
  financialPeriod: FinancialPeriodView,
): FinancialPeriodFormValues {
  return {
    name: financialPeriod.name,
    startingAt: financialPeriod.startingAt,
    endingAt: financialPeriod.endingAt,
    revenuesGoal: financialPeriod.revenuesGoal ?? null,
    expensesGoal: financialPeriod.expensesGoal ?? null,
  }
}
