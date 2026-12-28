import { flushPromises, mount } from '@vue/test-utils'
import { useForm } from 'vee-validate'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { z } from 'zod'
import InputField from '@/components/forms/InputField.vue'
import { dateTextSchema } from '@/schemas/fields'
import { toTypedSchema } from '@/schemas/typedSchema'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { createTestPlugins } from '@/test/mounting'

const requiredDate = toTypedSchema(z.object({ field: dateTextSchema.min(1) }))
const optionalDate = toTypedSchema(z.object({ field: dateTextSchema.nullish() }))

function render(
  props: Record<string, unknown>,
  initial = '',
  validationSchema: ReturnType<typeof toTypedSchema> = optionalDate,
) {
  const Host = defineComponent({
    setup() {
      const form = useForm({ initialValues: { field: initial }, validationSchema })
      return () =>
        h('div', [
          h(InputField, { name: 'field', label: 'Campo', ...props }),
          h('output', JSON.stringify(form.values.field)),
          h('button', { type: 'button', 'data-reset': '', onClick: () => form.resetForm() }),
        ])
    },
  })
  return mount(Host, { global: { plugins: createTestPlugins().plugins }, attachTo: document.body })
}

async function typeAndLeave(wrapper: ReturnType<typeof render>, text: string) {
  await wrapper.find('input').setValue(text)
  await wrapper.find('input').trigger('blur')
  await flushPromises()
}

describe('InputField', () => {
  beforeAll(() => {
    installZodErrorMap()
  })

  it('describes the input by the hint it shows', async () => {
    const wrapper = render({ hint: 'Vazio vale hoje.' })
    await flushPromises()

    const description = wrapper.find('[data-slot="form-description"]')
    expect(wrapper.find('input').attributes('aria-describedby')).toBe(description.attributes('id'))
  })

  it('points to no description without a hint, only to the validation message', async () => {
    const wrapper = render({}, '', requiredDate)
    await flushPromises()

    expect(wrapper.find('input').attributes('aria-describedby')).toBeUndefined()

    await typeAndLeave(wrapper, '31022026')
    await vi.waitFor(() =>
      expect(wrapper.find('input').attributes('aria-describedby')).toBe(
        wrapper.find('[data-slot="form-message"]').attributes('id'),
      ),
    )
  })

  it('renders a date field as the typed date input', () => {
    const wrapper = render({ type: 'date' }, '2026-09-22')

    expect(wrapper.find('[data-slot="date-input"]').exists()).toBe(true)
    expect(wrapper.find('input').element.value).toBe('22/09/2026')
  })

  it('stores the typed date as ISO text when the field is left', async () => {
    const wrapper = render({ type: 'date' })

    await typeAndLeave(wrapper, '22092026')

    expect(wrapper.find('output').text()).toBe('"2026-09-22"')
    expect(wrapper.find('input').element.value).toBe('22/09/2026')
    expect(wrapper.find('[data-slot="form-message"]').exists()).toBe(false)
  })

  it.each([
    ['an optional', optionalDate],
    ['a required', requiredDate],
  ])(
    'keeps the typed text of an invalid date in %s field and says it is invalid',
    async (_, schema) => {
      const wrapper = render({ type: 'date' }, '2026-03-15', schema)

      await typeAndLeave(wrapper, '31022026')

      expect(wrapper.find('output').text()).toBe('"31022026"')
      expect(wrapper.find('input').element.value).toBe('31022026')
      expect(wrapper.find('input').attributes('aria-invalid')).toBe('true')
      await vi.waitFor(() =>
        expect(wrapper.find('[data-slot="form-message"]').text()).toBe('Data inválida.'),
      )
    },
  )

  it('can empty the field after the same invalid text was committed twice', async () => {
    const wrapper = render({ type: 'date' }, '', optionalDate)

    await typeAndLeave(wrapper, '31022026')
    await wrapper.find('input').trigger('blur')
    await flushPromises()
    await typeAndLeave(wrapper, '')

    expect(wrapper.find('output').text()).toBe('""')
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined()
    await vi.waitFor(() => expect(wrapper.find('[data-slot="form-message"]').exists()).toBe(false))
  })

  it('clears the invalid text on reset after the same text was committed twice', async () => {
    const wrapper = render({ type: 'date' }, '', optionalDate)

    await typeAndLeave(wrapper, '31022026')
    await wrapper.find('input').trigger('blur')
    await flushPromises()
    await wrapper.find('[data-reset]').trigger('click')
    await flushPromises()

    expect(wrapper.find('input').element.value).toBe('')
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined()
  })

  it('clears the invalid text when the form is reset', async () => {
    const wrapper = render({ type: 'date' }, '', optionalDate)

    await typeAndLeave(wrapper, '31022026')
    await wrapper.find('[data-reset]').trigger('click')
    await flushPromises()

    expect(wrapper.find('output').text()).toBe('""')
    expect(wrapper.find('input').element.value).toBe('')
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.find('[data-slot="form-message"]').exists()).toBe(false)
  })

  it('clears the invalid date message once a valid date is typed', async () => {
    const wrapper = render({ type: 'date' })

    await typeAndLeave(wrapper, '31022026')
    await vi.waitFor(() => expect(wrapper.find('[data-slot="form-message"]').exists()).toBe(true))
    await typeAndLeave(wrapper, '22092026')

    await vi.waitFor(() => expect(wrapper.find('[data-slot="form-message"]').exists()).toBe(false))
  })

  it('treats an unset value of a date field as empty', () => {
    const Host = defineComponent({
      setup() {
        useForm()
        return () => h(InputField, { name: 'field', label: 'Campo', type: 'date' })
      },
    })
    const wrapper = mount(Host, {
      global: { plugins: createTestPlugins().plugins },
      attachTo: document.body,
    })

    expect(wrapper.find('input').element.value).toBe('')
  })

  it('keeps rendering other kinds of field as plain inputs', () => {
    const wrapper = render({ type: 'text' }, 'abc')

    expect(wrapper.find('[data-slot="date-input"]').exists()).toBe(false)
    expect(wrapper.find('input').element.value).toBe('abc')
  })

  it('counts the characters under the field, which stays free to go over the limit', async () => {
    const wrapper = render(
      { multiline: true, counter: 'below', maxlength: 5 },
      null as unknown as string,
    )
    await flushPromises()

    expect(wrapper.find('[data-slot="counter"]').text()).toBe('0/5')
    expect(wrapper.find('textarea').attributes('maxlength')).toBeUndefined()

    await wrapper.find('textarea').setValue('abc')
    await flushPromises()

    expect(wrapper.find('[data-slot="counter"]').text()).toBe('3/5')
  })
})
