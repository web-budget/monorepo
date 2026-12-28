import { flushPromises, mount } from '@vue/test-utils'
import { Lock } from 'lucide-vue-next'
import { beforeEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import ActionDialog from '@/components/common/ActionDialog.vue'
import { createTestPlugins } from '@/test/mounting'

type Props = InstanceType<typeof ActionDialog>['$props']

async function render(
  props: Partial<Props> = {},
  slots: Record<string, () => ReturnType<typeof h>> = {},
) {
  const wrapper = mount(ActionDialog, {
    props: { open: true, title: 'Fechar período?', ...props },
    slots: { default: () => h('p', { 'data-testid': 'content' }, 'conteúdo'), ...slots },
    attachTo: document.body,
    global: { plugins: createTestPlugins().plugins },
  })
  await flushPromises()
  return wrapper
}

function buttons() {
  return [
    ...document.body.querySelectorAll<HTMLButtonElement>('[data-slot="dialog-footer"] button'),
  ]
}

function description() {
  return document.body.querySelector('[data-slot="dialog-description"]')!
}

describe('ActionDialog', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('stays closed while it is not open', async () => {
    await render({ open: false })

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('stacks the header, the server errors, the content and the footer, in that order', async () => {
    await render({ description: 'Grava o resultado.', messages: ['O período mudou'] })

    const form = document.body.querySelector('[role="dialog"] > div')!
    expect([...form.children].map((child) => child.getAttribute('data-slot'))).toEqual([
      'dialog-header',
      'server-error',
      null,
      'dialog-footer',
    ])
    expect(document.body.querySelector('[data-slot="dialog-title"]')!.textContent).toBe(
      'Fechar período?',
    )
    expect(description().textContent!.trim()).toBe('Grava o resultado.')
    expect(description().className).not.toContain('sr-only')
  })

  it('names the close button of the corner in the language of the screen', async () => {
    await render()

    expect(document.body.querySelector('[data-slot="dialog-close"] .sr-only')!.textContent).toBe(
      'Fechar',
    )
  })

  it('shows no alert without messages', async () => {
    await render()

    expect(document.body.querySelector('[data-slot="server-error"]')).toBeNull()
  })

  it('keeps the description for the screen reader only when asked', async () => {
    await render({ description: 'Grava o resultado.', descriptionHidden: true })

    expect(description().className).toContain('sr-only')
    expect(description().textContent!.trim()).toBe('Grava o resultado.')
  })

  it('falls back to the title, for the screen reader only, without a description', async () => {
    await render()

    expect(description().className).toContain('sr-only')
    expect(description().textContent!.trim()).toBe('Fechar período?')
  })

  it('lets the description slot replace the text and keeps it visible', async () => {
    await render({}, { description: () => h('strong', 'rico') })

    expect(description().querySelector('strong')!.textContent).toBe('rico')
    expect(description().className).not.toContain('sr-only')
  })

  it('is medium by default and large on request', async () => {
    const wrapper = await render()
    const dialog = () => document.body.querySelector('[role="dialog"]')!
    expect(dialog().className).toContain('sm:max-w-md')

    await wrapper.setProps({ width: 'lg' })
    expect(dialog().className).toContain('sm:max-w-lg')
    expect(dialog().className).not.toContain('sm:max-w-md')
  })

  it('passes the attributes to the dialog content', async () => {
    const wrapper = mount(ActionDialog, {
      props: { open: true, title: 'Título' },
      attrs: { 'data-slot': 'meu-dialogo' },
      attachTo: document.body,
      global: { plugins: createTestPlugins().plugins },
    })
    await flushPromises()

    expect(document.body.querySelector('[data-slot="meu-dialogo"]')).not.toBeNull()
    wrapper.unmount()
  })

  it('offers only Cancel without a confirm label, and the label of Cancel can change', async () => {
    const wrapper = await render({ cancelLabel: 'Fechar' })

    expect(buttons().map((button) => button.textContent!.trim())).toEqual(['Fechar'])
    buttons()[0]!.click()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('cancels with the standard label and does not take the focus from a field', async () => {
    await render({ confirmLabel: 'Confirmar' })

    expect(buttons().map((button) => button.textContent!.trim())).toEqual(['Cancelar', 'Confirmar'])
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    buttons()[0]!.dispatchEvent(press)
    expect(press.defaultPrevented).toBe(true)
  })

  it('confirms with a click, with the variant and the icon of the action', async () => {
    const wrapper = await render({
      confirmLabel: 'Fechar período',
      confirmIcon: Lock,
      confirmVariant: 'destructive',
    })

    const confirm = buttons()[1]!
    expect(confirm.type).toBe('button')
    expect(confirm.className).toContain('bg-destructive')
    expect(confirm.querySelector('svg')).not.toBeNull()
    confirm.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('has no icon unless one is given', async () => {
    await render({ confirmLabel: 'Aprovar' })

    expect(buttons()[1]!.querySelector('svg')).toBeNull()
  })

  it('disables the confirmation while loading or when the dialog says so', async () => {
    const wrapper = await render({ confirmLabel: 'Confirmar' })
    expect(buttons()[1]!.disabled).toBe(false)

    await wrapper.setProps({ loading: true })
    expect(buttons()[1]!.disabled).toBe(true)

    await wrapper.setProps({ loading: false, confirmDisabled: true })
    expect(buttons()[1]!.disabled).toBe(true)
  })

  it('wraps the content in a form that confirms on submit', async () => {
    const wrapper = await render({ confirmLabel: 'Salvar', form: true })

    const form = document.body.querySelector('form')!
    expect(form.noValidate).toBe(true)
    expect(buttons()[1]!.type).toBe('submit')
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('does not wrap the content in a form by default', async () => {
    await render({ confirmLabel: 'Confirmar' })

    expect(document.body.querySelector('form')).toBeNull()
  })

  it('lets the footer slot replace the buttons', async () => {
    await render({ confirmLabel: 'Confirmar' }, { footer: () => h('button', 'Outra') })

    expect(buttons().map((button) => button.textContent)).toEqual(['Outra'])
  })

  it('asks to close with Escape', async () => {
    const wrapper = await render()

    document.body
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
