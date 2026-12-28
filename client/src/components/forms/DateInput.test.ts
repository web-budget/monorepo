import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DateInput from '@/components/forms/DateInput.vue'
import { createTestPlugins } from '@/test/mounting'

function render(modelValue = '', props: Record<string, unknown> = {}) {
  return mount(DateInput, {
    props: { modelValue, ...props },
    global: { plugins: createTestPlugins().plugins },
    attachTo: document.body,
  })
}

function textbox(wrapper: ReturnType<typeof render>) {
  return wrapper.get('input')
}

function calendarDays() {
  return [...document.body.querySelectorAll<HTMLElement>('[data-slot="calendar-cell-trigger"]')]
}

describe('DateInput', () => {
  it('shows an ISO value as day, month and year', () => {
    const wrapper = render('2026-09-22')

    expect(textbox(wrapper).element.value).toBe('22/09/2026')
    expect(textbox(wrapper).attributes('inputmode')).toBe('numeric')
    expect(textbox(wrapper).attributes('placeholder')).toBe('dd/mm/aaaa')
  })

  it('shows nothing for an empty value', () => {
    expect(textbox(render()).element.value).toBe('')
  })

  it('reads digits typed without slashes when the field is left', async () => {
    const wrapper = render()

    await textbox(wrapper).setValue('22092026')
    await textbox(wrapper).trigger('blur')

    expect(textbox(wrapper).element.value).toBe('22/09/2026')
    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-09-22']])
    expect(wrapper.emitted('commit')).toEqual([[false, '']])
    expect(textbox(wrapper).attributes('aria-invalid')).toBeUndefined()
  })

  it('reads a date typed with slashes when Enter is pressed', async () => {
    const wrapper = render()

    await textbox(wrapper).setValue('22/09/2026')
    await textbox(wrapper).trigger('keydown.enter')

    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-09-22']])
  })

  it('empties the value, flags a date that does not exist and sends the typed text along', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('31022026')
    await textbox(wrapper).trigger('blur')

    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(wrapper.emitted('commit')).toEqual([[true, '31022026']])
    expect(textbox(wrapper).attributes('aria-invalid')).toBe('true')
    expect(textbox(wrapper).element.value).toBe('31022026')
  })

  it('keeps the typed text when the emptied value comes back from the parent', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('31022026')
    await textbox(wrapper).trigger('blur')
    await wrapper.setProps({ modelValue: '' })

    expect(textbox(wrapper).element.value).toBe('31022026')
    expect(textbox(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('keeps the invalid text and its flag when the parent stores that text as the value', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('31022026')
    await textbox(wrapper).trigger('blur')
    await wrapper.setProps({ modelValue: '31022026' })

    expect(textbox(wrapper).element.value).toBe('31022026')
    expect(textbox(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('flags an ISO shaped text that is not a date', () => {
    const wrapper = render('2026-02-31')

    expect(textbox(wrapper).element.value).toBe('2026-02-31')
    expect(textbox(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('shows an invalid text it is given from the start and flags it', () => {
    const wrapper = render('31022026')

    expect(textbox(wrapper).element.value).toBe('31022026')
    expect(textbox(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('clears the invalid text when the parent empties the value it stored', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('31022026')
    await textbox(wrapper).trigger('blur')
    await wrapper.setProps({ modelValue: '31022026' })
    await wrapper.setProps({ modelValue: '' })

    expect(textbox(wrapper).element.value).toBe('')
    expect(textbox(wrapper).attributes('aria-invalid')).toBeUndefined()
  })

  it('clears the flag when the parent sets a new date', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('abc')
    await textbox(wrapper).trigger('blur')
    await wrapper.setProps({ modelValue: '2026-10-01' })

    expect(textbox(wrapper).element.value).toBe('01/10/2026')
    expect(textbox(wrapper).attributes('aria-invalid')).toBeUndefined()
  })

  it('empties the value when the text is cleared', async () => {
    const wrapper = render('2026-03-15')

    await textbox(wrapper).setValue('   ')
    await textbox(wrapper).trigger('blur')

    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(wrapper.emitted('commit')).toEqual([[false, '']])
    expect(textbox(wrapper).attributes('aria-invalid')).toBeUndefined()
  })

  it('does not emit a value when the field is left without a change', async () => {
    const wrapper = render('2026-09-22')

    await textbox(wrapper).trigger('blur')

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('commit')).toEqual([[false, '']])
  })

  it('shows the invalid date message only when asked to', async () => {
    const quiet = render()
    const loud = render('', { showError: true })

    await textbox(quiet).setValue('abc')
    await textbox(quiet).trigger('blur')
    await textbox(loud).setValue('abc')
    await textbox(loud).trigger('blur')

    expect(quiet.text()).toBe('')
    expect(loud.text()).toBe('Data inválida.')
  })

  it('does not open the calendar when the field is clicked or focused', async () => {
    const wrapper = render('2026-09-22')

    await textbox(wrapper).trigger('click')
    await textbox(wrapper).trigger('focus')

    expect(document.body.querySelector('[data-slot="calendar"]')).toBeNull()
  })

  it('names the calendar and its buttons in the language of the screen', async () => {
    const wrapper = render('2026-09-22')

    await wrapper.get('button[aria-label="Abrir calendário"]').trigger('click')
    await flushPromises()

    const calendar = document.body.querySelector('[data-slot="calendar"]')!
    const label = (slot: string) =>
      calendar.querySelector(`[data-slot="${slot}"]`)!.getAttribute('aria-label')
    expect(calendar.getAttribute('aria-label')).toBe('Calendário, setembro de 2026')
    expect(label('calendar-prev-button')).toBe('Mês anterior')
    expect(label('calendar-next-button')).toBe('Próximo mês')
    expect(calendar.textContent).not.toContain('Event Date')
    wrapper.unmount()
  })

  it('picks a date from the calendar opened by the button', async () => {
    const wrapper = render('2026-09-22')

    await wrapper.get('button[aria-label="Abrir calendário"]').trigger('click')
    await flushPromises()
    const picked = calendarDays().find(
      (day) => day.textContent?.trim() === '10' && !day.hasAttribute('data-outside-view'),
    )
    picked?.click()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-09-10']])
    expect(textbox(wrapper).element.value).toBe('10/09/2026')
    expect(document.body.querySelector('[data-slot="calendar"]')).toBeNull()
  })

  it('clears the date when the selected day is clicked again', async () => {
    const wrapper = render('2026-09-22')

    await wrapper.get('button[aria-label="Abrir calendário"]').trigger('click')
    await flushPromises()
    document.body.querySelector<HTMLElement>('[data-selected]')?.click()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(textbox(wrapper).element.value).toBe('')
  })

  it('opens the calendar without a selected day for an empty value', async () => {
    const wrapper = render()

    await wrapper.get('button[aria-label="Abrir calendário"]').trigger('click')
    await flushPromises()

    expect(document.body.querySelector('[data-slot="calendar"]')).not.toBeNull()
    expect(document.body.querySelector('[data-selected]')).toBeNull()
  })

  it('disables the button together with the field', () => {
    const wrapper = render('', { disabled: true })

    expect(textbox(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})
