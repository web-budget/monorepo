import type { FormContext, GenericObject, Path } from 'vee-validate'
import { watch } from 'vue'

interface ConditionalFieldGroup<Values extends GenericObject> {
  fields: Path<Values>[]
  visible: () => boolean
}

export function useConditionalFields<Values extends GenericObject, Output extends GenericObject>(
  form: Pick<FormContext<Values, Output>, 'meta' | 'setFieldValue'>,
  groups: ConditionalFieldGroup<Values>[],
) {
  for (const group of groups) {
    watch(group.visible, (visible) => {
      if (visible) {
        return
      }
      const initialValues = form.meta.value.initialValues as GenericObject
      for (const field of group.fields) {
        form.setFieldValue(field, initialValues[field], false)
      }
    })
  }
}
