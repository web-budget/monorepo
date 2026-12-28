import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'

interface DialogRequest {
  isOpen: () => boolean
  errors: ReturnType<typeof useServerErrors>
  about: string
}

export function useDialogAnswers(page: ReturnType<typeof useServerErrors>) {
  const stillMounted = useStillMounted()

  async function answer(
    action: () => Promise<unknown>,
    { isOpen, errors, about }: DialogRequest,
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
