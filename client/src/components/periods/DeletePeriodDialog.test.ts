import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import DeletePeriodDialog from '@/components/periods/DeletePeriodDialog.vue'
import { createTestPlugins } from '@/test/mounting'

async function render(props: {
  period: { name: string } | null
  launched: number
  undoableImports?: number
}) {
  const wrapper = mount(DeletePeriodDialog, {
    props: { loading: false, ...props },
    attachTo: document.body,
    global: { plugins: createTestPlugins().plugins },
  })
  await flushPromises()
  return wrapper
}

function dialogButtons() {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].map(
    (button) => button.textContent!.trim(),
  )
}

function dialogButton(label: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (button) => button.textContent?.trim() === label,
  )!
}

const empty = { period: { name: 'Outubro de 2026' }, launched: 0 }

describe('DeletePeriodDialog', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('warns what goes away with a period without movements and offers to delete it', async () => {
    const wrapper = await render(empty)

    expect(document.body.textContent).toContain('Excluir Outubro de 2026?')
    expect(document.body.textContent).toContain(
      'As faturas sem compras e as importações deste período também serão excluídas.',
    )
    expect(dialogButtons()).toEqual(expect.arrayContaining(['Cancelar', 'Excluir']))
    expect(dialogButtons()).not.toContain('Ver movimentos')

    dialogButton('Excluir').click()

    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('viewMovements')).toBeUndefined()
  })

  it.each([
    [1, 'Este período tem 1 movimento. Exclua-o antes de excluir o período.'],
    [7, 'Este período tem 7 movimentos. Exclua-os antes de excluir o período.'],
  ])('asks to delete the %i movements first and leads to them', async (launched, message) => {
    const wrapper = await render({ ...empty, launched })

    expect(document.body.textContent).toContain('Excluir Outubro de 2026?')
    expect(document.body.textContent).toContain(message)
    expect(document.body.textContent).not.toContain('também serão excluídas')
    expect(dialogButtons()).not.toContain('Excluir')

    dialogButton('Ver movimentos').click()

    expect(wrapper.emitted('viewMovements')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it.each([
    [
      1,
      'Este período tem 1 importação que ainda pode ser desfeita. Desfaça-a antes de excluir o período.',
    ],
    [
      2,
      'Este período tem 2 importações que ainda podem ser desfeitas. Desfaça-as antes de excluir o período.',
    ],
  ])('asks to undo the %i imports before anything else', async (undoableImports, message) => {
    const wrapper = await render({ ...empty, launched: 7, undoableImports })

    expect(document.body.textContent).toContain('Excluir Outubro de 2026?')
    expect(document.body.textContent).toContain(message)
    expect(document.body.textContent).not.toContain('movimentos')
    expect(dialogButtons()).not.toContain('Excluir')
    expect(dialogButtons()).not.toContain('Ver movimentos')

    dialogButton('Ver importações').click()

    expect(wrapper.emitted('viewImports')).toHaveLength(1)
    expect(wrapper.emitted('viewMovements')).toBeUndefined()
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('stays closed without a period and keeps its name while it closes', async () => {
    const wrapper = await render({ period: null, launched: 0 })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await wrapper.setProps({ period: { name: 'Setembro de 2026' } })
    await flushPromises()
    expect(document.body.textContent).toContain('Excluir Setembro de 2026?')

    await wrapper.setProps({ period: null })
    expect(document.body.textContent).toContain('Excluir Setembro de 2026?')
  })

  it('shows the server errors inside the dialog and cancels', async () => {
    const wrapper = await render(empty)
    expect(document.body.querySelector('[data-slot="server-error"]')).toBeNull()

    await wrapper.setProps({ messages: ['O período tem compras no cartão'] })
    dialogButton('Cancelar').click()

    expect(document.body.querySelector('[data-slot="server-error"]')!.textContent).toContain(
      'O período tem compras no cartão',
    )
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
