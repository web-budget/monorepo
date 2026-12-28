import { toTypedSchema } from '@/schemas/typedSchema'
import { z } from 'zod'
import { fitsPasswordBytes, meetsPasswordRequirements } from '@/utils/passwordRules'

export const recoverPasswordSchema = z
  .object({
    password: z
      .string()
      .refine(meetsPasswordRequirements, { params: { i18n: 'password-requirements' } })
      .refine(fitsPasswordBytes, { params: { i18n: 'password-too-long' } }),
    confirmation: z.string().min(1),
  })
  .refine(({ password, confirmation }) => password === confirmation, {
    path: ['confirmation'],
    params: { i18n: 'password-mismatch' },
  })

export const recoverPasswordFormSchema = toTypedSchema(recoverPasswordSchema)
