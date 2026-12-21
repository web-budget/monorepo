import { mount } from '@vue/test-utils'
import { useField, useForm } from 'vee-validate'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { settle } from '@/test/settle'
import { useConditionalFields } from './useConditionalFields'

interface Values {
  enabled: boolean
  note?: string
  amount?: number
  other?: string
}

const ConditionalField = defineComponent({
  props: { name: { type: String, required: true } },
  setup(props) {
    const { value } = useField(() => props.name)
    return () => h('span', { 'data-field': props.name }, String(value.value))
  },
})

function mountForm(initialValues: Values) {
  let form!: ReturnType<typeof useForm<Values>>
  const wrapper = mount(
    defineComponent({
      setup() {
        form = useForm<Values>({ initialValues, keepValuesOnUnmount: true })
        useConditionalFields(form, [
          { fields: ['note', 'amount'], visible: () => form.values.enabled },
          { fields: ['other'], visible: () => !form.values.enabled },
        ])
        return () => [
          form.values.enabled
            ? [h(ConditionalField, { name: 'note' }), h(ConditionalField, { name: 'amount' })]
            : h(ConditionalField, { name: 'other' }),
        ]
      },
    }),
  )
  return { form, wrapper }
}

describe('useConditionalFields', () => {
  it('returns hidden fields to the initial values', async () => {
    const { form } = mountForm({ enabled: true, note: 'default', amount: 12, other: 'else' })

    form.setFieldValue('note', 'typed')
    form.setFieldValue('amount', 99)
    form.setFieldValue('enabled', false)
    await settle()

    expect(form.values.note).toBe('default')
    expect(form.values.amount).toBe(12)
    expect(form.values.other).toBe('else')
  })

  it('shows the default again when the group becomes visible', async () => {
    const { form, wrapper } = mountForm({ enabled: true, note: 'default', amount: 12 })

    form.setFieldValue('note', 'typed')
    form.setFieldValue('enabled', false)
    await settle()
    form.setFieldValue('enabled', true)
    await settle()

    expect(wrapper.get('[data-field="note"]').text()).toBe('default')
    expect(wrapper.get('[data-field="amount"]').text()).toBe('12')
  })

  it('does not touch a group that stays visible', async () => {
    const { form } = mountForm({ enabled: true, note: 'default' })

    form.setFieldValue('note', 'typed')
    await settle()

    expect(form.values.note).toBe('typed')
  })

  it('follows the values of the latest reset', async () => {
    const { form } = mountForm({ enabled: true, note: 'default', amount: 12 })

    form.resetForm({ values: { enabled: true, note: 'loaded', amount: 40 } })
    await settle()
    form.setFieldValue('note', 'typed')
    form.setFieldValue('enabled', false)
    await settle()

    expect(form.values.note).toBe('loaded')
    expect(form.values.amount).toBe(40)
  })

  it('restores the fields without asking for validation', async () => {
    const setFieldValue = vi.fn<(field: string, value: unknown, validate: boolean) => void>()
    const enabled = ref(true)
    useConditionalFields(
      { meta: ref({ initialValues: { note: 'default' } }) as never, setFieldValue },
      [{ fields: ['note'], visible: () => enabled.value }],
    )

    enabled.value = false
    await nextTick()

    expect(setFieldValue).toHaveBeenCalledExactlyOnceWith('note', 'default', false)
  })

  it('keeps the form clean after hiding fields that were never changed', async () => {
    const { form } = mountForm({ enabled: true, note: 'default', amount: 12 })

    form.setFieldValue('enabled', false)
    form.resetForm({ values: { enabled: false, note: 'default', amount: 12 } })
    await settle()

    expect(form.meta.value.dirty).toBe(false)
  })
})
