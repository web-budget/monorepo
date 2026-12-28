import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import InformValueDialog from '@/components/movements/InformValueDialog.vue'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { settle } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'

const energy = { id: 'm-1', name: 'Conta de energia', value: 100 }

async function render(loading = false, messages: string[] = []) {
  installZodErrorMap()
  const { plugins } = createTestPlugins()
  const wrapper = mount(InformValueDialog, {
    props: { movement: null, loading, messages },
    attachTo: document.body,
    global: { plugins },
  })
  await wrapper.setProps({ movement: energy })
  await flushPromises()
  return wrapper
}

function input() {
  return document.body.querySelector<HTMLInputElement>('[name="value"]')!
}

async function type(value: string) {
  input().value = value
  input().dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

async function submit() {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

describe('InformValueDialog', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('opens with the estimate under the name of the movement', async () => {
    await render()

    expect(document.body.textContent).toContain('Informar o valor de “Conta de energia”')
    expect(input().value).toBe('100,00')
  })

  it('keeps the movement on screen while it closes', async () => {
    const wrapper = await render()

    await wrapper.setProps({ movement: null })

    expect(document.body.textContent).toContain('Informar o valor de “Conta de energia”')
    expect(input().value).toBe('100,00')
  })

  it('confirms nothing while it closes', async () => {
    const wrapper = await render()

    await wrapper.setProps({ movement: null })
    await submit()

    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('starts over from the estimate when it opens again', async () => {
    const wrapper = await render()
    await type('250,00')

    await wrapper.setProps({ movement: null })
    await flushPromises()
    await wrapper.setProps({ movement: energy })
    await flushPromises()

    expect(input().value).toBe('100,00')
  })

  it('opens with the value focused and selected, so that typing replaces it', async () => {
    await render()
    await settle()

    expect(document.activeElement).toBe(input())
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, 6])
  })

  it('confirms the typed value', async () => {
    const wrapper = await render()

    await type('12000')
    await submit()

    expect(wrapper.emitted('confirm')).toEqual([[energy, 120]])
  })

  it.each(['', '0'])('requires a value when it is "%s"', async (digits) => {
    const wrapper = await render()

    await type(digits)
    await submit()

    expect(document.body.textContent).toContain('Campo obrigatório')
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('gives the focus back to the value when it is submitted without one', async () => {
    await render()
    await type('')
    document.body.querySelector<HTMLButtonElement>('button[type="submit"]')!.focus()

    await submit()

    expect(document.activeElement).toBe(input())
  })

  it('does not confirm again while saving', async () => {
    const wrapper = await render(true)

    await submit()

    const confirm = document.body.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(confirm.disabled).toBe(true)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('shows the refusal of the server and closes on cancel', async () => {
    const wrapper = await render(false, ['O movimento já foi pago'])

    expect(document.body.querySelector('[data-slot="server-error"]')!.textContent).toContain(
      'O movimento já foi pago',
    )
    ;[...document.body.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Cancelar')!
      .click()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
