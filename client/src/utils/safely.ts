import { markHandled } from '@/utils/handledErrors'

export async function safely<T>(operation: () => Promise<T>): Promise<T | null> {
  try {
    return await operation()
  } catch (error) {
    markHandled(error)
    return null
  }
}
