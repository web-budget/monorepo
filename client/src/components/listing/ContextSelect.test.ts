import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import ContextSelect from '@/components/listing/ContextSelect.vue'

const PERIODS = [
  { value: 'all', label: 'Todos' },
  { value: 'p-11', label: 'Novembro 2026' },
  { value: 'p-10', label: 'Outubro 2026' },
]

const WALLETS = [
  { value: 'w-1', label: 'Conta corrente' },
  { value: 'w-2', label: 'Poupança' },
]

function render(props: Record<string, unknown> = {}) {
  return mount(ContextSelect, {
    props: { label: 'Período', options: PERIODS, modelValue: 'p-11', ...props },
    attachTo: document.body,
  })
}

function trigger(wrapper: ReturnType<typeof render>) {
  return wrapper.get('button[data-slot="context-select"]')
}

function listedOptions() {
  return [...document.body.querySelectorAll<HTMLElement>('[data-slot="context-select-option"]')]
}

async function open(wrapper: ReturnType<typeof render>) {
  await trigger(wrapper).trigger('click')
  await flushPromises()
}

describe('ContextSelect', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('shows the label in grey and the chosen option in weight 500, 36px tall', () => {
    const wrapper = render()

    const button = trigger(wrapper)
    expect(button.classes()).toContain('h-9')
    const [label, value] = button.findAll('span')
    expect(label!.text()).toBe('Período')
    expect(label!.classes()).toContain('text-muted-foreground')
    expect(value!.text()).toBe('Novembro 2026')
    expect(value!.classes()).toContain('font-medium')
    expect(button.find('svg').exists()).toBe(true)
  })

  it('shows no value when the model is not among the options', () => {
    const wrapper = render({ modelValue: '' })

    expect(trigger(wrapper).findAll('span')[1]!.text()).toBe('')
  })

  it('fills the width on a phone and fits the content from md on', () => {
    expect(trigger(render()).classes()).toEqual(expect.arrayContaining(['w-full', 'md:w-auto']))
  })

  it('opens the list with a check before the chosen option', async () => {
    const wrapper = render()

    await open(wrapper)

    const options = listedOptions()
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'Todos',
      'Novembro 2026',
      'Outubro 2026',
    ])
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ])
    expect(
      options.map((option) => option.querySelector('svg')!.classList.contains('invisible')),
    ).toEqual([true, false, true])
    expect(options[1]!.firstElementChild!.tagName.toLowerCase()).toBe('svg')
  })

  it('sizes the popover to its content, never narrower than the trigger nor wider than the screen', async () => {
    await open(render())

    const content = document.body.querySelector<HTMLElement>('[data-slot="popover-content"]')!
    expect(content.classList).toContain('w-max')
    expect(content.classList).toContain('min-w-[max(var(--reka-popover-trigger-width),13rem)]')
    expect(content.classList).toContain('max-w-(--reka-popover-content-available-width)')
    expect(content.getAttribute('data-align')).toBe('end')
  })

  it('scrolls the list vertically only and keeps every label on one line', async () => {
    await open(render())

    const group = document.body.querySelector<HTMLElement>('[role="group"]')!
    expect([...group.classList]).toEqual(
      expect.arrayContaining(['max-h-60', 'overflow-y-auto', 'overflow-x-hidden']),
    )
    for (const option of listedOptions()) {
      const label = option.querySelector('span')!
      expect(label.classList).toContain('whitespace-nowrap')
      expect(label.classList).not.toContain('truncate')
    }
  })

  it('emits the chosen value and closes the list', async () => {
    const wrapper = render()
    await open(wrapper)

    listedOptions()[2]!.click()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['p-10']])
    expect(listedOptions()).toHaveLength(0)
  })

  it('has no option for all of them when the view does not pass it', async () => {
    const wrapper = render({ label: 'Carteira', options: WALLETS, modelValue: 'w-1' })

    await open(wrapper)

    expect(listedOptions().map((option) => option.textContent?.trim())).toEqual([
      'Conta corrente',
      'Poupança',
    ])
    expect(document.body.textContent).not.toContain('Todas')
    expect(document.body.textContent).not.toContain('Todos')
  })
})
