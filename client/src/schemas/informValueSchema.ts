import { z } from 'zod'
import { toTypedSchema } from '@/schemas/typedSchema'

export const informValueSchema = toTypedSchema(
  z.object({
    value: z.preprocess((value) => (value === null || value === 0 ? undefined : value), z.number()),
  }),
)
