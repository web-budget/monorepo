import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import i18n from '@/locales'

type Slots = Record<string, () => unknown>

function render(props: { label?: string; contentClass?: string } = {}, slots: Slots = {}) {
  return mount(RowActionsMenu, {
    props,
    slots: { default: () => h('div', 'Ação'), ...slots } as never,
    attachTo: document.body,
    global: { plugins: [i18n] },
  })
}

async function openMenu(wrapper: ReturnType<typeof render>) {
  await wrapper.find('button').trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

describe('RowActionsMenu', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('labels the trigger with the default text', () => {
    const wrapper = render()

    expect(wrapper.find('button').attributes('aria-label')).toBe('Mais ações')
  })

  it('labels the trigger with the given label', () => {
    const wrapper = render({ label: 'Mais ações de Conta' })

    expect(wrapper.find('button').attributes('aria-label')).toBe('Mais ações de Conta')
  })

  it('keeps the menu closed until the trigger is activated', async () => {
    const wrapper = render()

    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    await openMenu(wrapper)

    const menu = document.body.querySelector('[role="menu"]')
    expect(menu?.textContent).toContain('Ação')
    expect(menu?.className).toContain('min-w-44')
  })

  it('shows the danger slot after a separator', async () => {
    const wrapper = render({}, { danger: () => h('div', 'Perigo') })
    await openMenu(wrapper)

    const menu = document.body.querySelector('[role="menu"]')
    const order = Array.from(menu?.children ?? []).map(
      (child) => child.getAttribute('role') ?? child.textContent,
    )
    expect(order).toEqual(['Ação', 'separator', 'Perigo'])
  })

  it('omits the separator without a danger slot', async () => {
    const wrapper = render()
    await openMenu(wrapper)

    expect(document.body.querySelector('[role="separator"]')).toBeNull()
  })

  it('widens the menu with the given class', async () => {
    const wrapper = render({ contentClass: 'min-w-52' })

    await openMenu(wrapper)

    const classes = document.body.querySelector('[role="menu"]')!.classList
    expect(classes.contains('min-w-52')).toBe(true)
    expect(classes.contains('min-w-44')).toBe(false)
  })
})
