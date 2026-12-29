import type { FormContext, GenericObject } from 'vee-validate'
import { computed, nextTick, ref } from 'vue'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useDiscardGuard } from '@/composables/useDiscardGuard'
import { useServerErrors } from '@/composables/useServerErrors'
import { focusFirstInvalidControl } from '@/utils/focusFirstControl'

interface ConfigurationFormOptions<
  Values extends GenericObject,
  Output extends GenericObject,
  Saved,
> {
  form: FormContext<Values, Output>
  find: () => Promise<Saved>
  update: (values: Output) => Promise<Saved>
  toFormValues: (saved: Saved) => Values
  onSaved: (saved: Saved) => void
}

export function useConfigurationForm<
  Values extends GenericObject,
  Output extends GenericObject,
  Saved,
>(options: ConfigurationFormOptions<Values, Output, Saved>) {
  const errors = useServerErrors()
  const { messages, fields, run } = errors
  const { answer } = useDialogAnswers(errors)

  function write(action: () => Promise<unknown>) {
    return answer(action, { errors })
  }

  const submitting = ref(false)
  const loadingRecord = ref(false)
  const loadFailed = ref(false)
  const dirty = computed(() => options.form.meta.value.dirty)

  useDiscardGuard(
    () => dirty.value,
    () => '',
  )

  function show(saved: Saved) {
    options.form.resetForm({
      values: options.toFormValues(saved),
    } as Parameters<typeof options.form.resetForm>[0])
  }

  async function load() {
    loadingRecord.value = true
    try {
      loadFailed.value = !(await run(async () => show(await options.find())))
    } finally {
      loadingRecord.value = false
    }
  }

  const onSubmit = options.form.handleSubmit(
    async (values) => {
      submitting.value = true
      try {
        await write(async () => {
          const saved = await options.update(values)
          show(saved)
          options.onSaved(saved)
        })
      } finally {
        submitting.value = false
      }
    },
    () => nextTick(focusFirstInvalidControl),
  )

  function discard() {
    options.form.resetForm()
  }

  return {
    messages,
    fields,
    write,
    submitting,
    loadingRecord,
    loadFailed,
    dirty,
    load,
    onSubmit,
    discard,
  }
}
