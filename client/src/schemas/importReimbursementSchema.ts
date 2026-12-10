import { toTypedSchema } from '@/schemas/typedSchema'
import { z } from 'zod'
import type { ImportReimbursementForm } from '@/types'

export const MAX_REIMBURSEMENT_NAME = 150

export const importReimbursementSchema = z.object({
  name: z.string().trim().min(1).max(MAX_REIMBURSEMENT_NAME),
  value: z.number().positive(),
  costCenter: z.string().min(1),
  classification: z.string().min(1),
})

export const importReimbursementFormSchema = toTypedSchema(importReimbursementSchema)

export type ImportReimbursementFormValues = z.infer<typeof importReimbursementSchema>

export function toImportReimbursementForm(
  values: ImportReimbursementFormValues,
): ImportReimbursementForm {
  return {
    name: values.name,
    value: values.value,
    costCenter: values.costCenter,
    classification: values.classification,
  }
}
