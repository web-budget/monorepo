import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'

interface CrudDetailOptions {
  routeName: string
  entity: string
  id: () => string
  name: () => string | undefined
  findOne: (id: string) => Promise<unknown>
  remove: (id: string) => Promise<void>
}

export function useCrudDetail(options: CrudDetailOptions) {
  const router = useRouter()
  const { confirmRemoval } = useConfirmDialog()
  const { showSuccess } = useNotification()
  const errors = useServerErrors()
  const { messages, clear: clearErrors, run } = errors
  const { answer, stillMounted } = useDialogAnswers(errors)

  function changeToList() {
    return router.push({ name: options.routeName })
  }

  function changeToUpdate() {
    return router.push({ name: `${options.routeName}.update`, params: { id: options.id() } })
  }

  async function remove() {
    const name = options.name() ?? ''
    if (!(await confirmRemoval(options.entity, name))) {
      return
    }
    if (await answer(() => options.remove(options.id()), { errors })) {
      showSuccess(
        `${options.entity}.toast.removed`,
        `${options.entity}.toast.removed-detail`,
        true,
        {
          name,
        },
      )
      if (stillMounted()) {
        await changeToList()
      }
    }
  }

  onMounted(() => run(() => options.findOne(options.id())))

  return { messages, clearErrors, changeToList, changeToUpdate, remove }
}
