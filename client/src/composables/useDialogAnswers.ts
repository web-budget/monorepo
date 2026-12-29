import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'

type ServerErrors = ReturnType<typeof useServerErrors>

interface DialogRequest {
  errors: ServerErrors
  about?: string
  isOpen?: () => boolean
}

export function useDialogAnswers(page: ServerErrors) {
  const stillMounted = useStillMounted()

  async function answer(
    action: () => Promise<unknown>,
    { errors, about, isOpen = () => true }: DialogRequest,
  ): Promise<boolean> {
    errors.clear()
    try {
      await action()
      return true
    } catch (error) {
      if (stillMounted()) {
        const failure = () => Promise.reject(error)
        await (isOpen() ? errors.run(failure) : page.run(failure, about))
      }
      return false
    }
  }

  return { answer, stillMounted }
}
