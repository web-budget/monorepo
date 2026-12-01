import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BarFilter from '@/components/listing/BarFilter.vue'

const OPTIONS = [
  { value: 'INCOME', label: 'Receitas' },
  { value: 'EXPENSE', label: 'Despesas' },
]

function render(props: Record<string, unknown> = {}) {
  return mount(BarFilter, {
    props: { label: 'Tipo', allLabel: 'Todos', options: OPTIONS, modelValue: '', ...props },
    attachTo: document.body,
  })
}

function trigger(wrapper: ReturnType<typeof render>) {
  return wrapper.find('button[data-slot="bar-filter"]')
}

function listedOptions() {
  return [...document.body.querySelectorAll<HTMLElement>('[data-slot="bar-filter-option"]')]
}

async function open(wrapper: ReturnType<typeof render>) {
  await trigger(wrapper).trigger('click')
  await flushPromises()
}

describe('BarFilter', () => {
  it('shows the label in grey and the all option as the value by default', () => {
    const wrapper = render()

    const button = trigger(wrapper)
    expect(button.findAll('span').map((part) => part.text())).toEqual(['Tipo', 'Todos'])
    expect(button.attributes('data-applied')).toBe('false')
    expect(button.classes()).not.toContain('bg-accent')
    expect(button.findAll('span')[0]!.classes()).toContain('text-muted-foreground')
    expect(button.findAll('span')[1]!.classes()).toContain('font-medium')
    expect(button.find('svg').exists()).toBe(true)
  })

  it('is 40px tall and 180px wide on desktop', () => {
    expect(trigger(render()).classes()).toEqual(expect.arrayContaining(['h-10', 'md:w-45']))
  })

  it('lists the all option first and marks the current one with a check', async () => {
    const wrapper = render()

    await open(wrapper)

    const options = listedOptions()
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'Todos',
      'Receitas',
      'Despesas',
    ])
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ])
    expect(options[0]!.querySelector('svg')!.classList.contains('invisible')).toBe(false)
    expect(options[1]!.querySelector('svg')!.classList.contains('invisible')).toBe(true)
  })

  it('emits the chosen value and closes the list', async () => {
    const wrapper = render()
    await open(wrapper)

    listedOptions()[2]!.click()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['EXPENSE']])
    expect(listedOptions()).toHaveLength(0)
  })

  it('emits an empty value when the all option is chosen', async () => {
    const wrapper = render({ modelValue: 'INCOME' })
    await open(wrapper)

    listedOptions()[0]!.click()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
  })

  it('shows the chosen value and turns green when it is off the default', async () => {
    const wrapper = render({ modelValue: 'INCOME' })

    const button = trigger(wrapper)
    expect(button.findAll('span').map((part) => part.text())).toEqual(['Tipo', 'Receitas'])
    expect(button.attributes('data-applied')).toBe('true')
    expect(button.classes()).toEqual(
      expect.arrayContaining(['bg-accent', 'text-accent-foreground', 'border-primary/45']),
    )

    await open(wrapper)
    expect(listedOptions().map((option) => option.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ])
  })

  it('has no search field unless a placeholder is given', async () => {
    const wrapper = render()

    await open(wrapper)

    expect(document.body.querySelector('input[type="search"]')).toBeNull()
  })

  it('filters the list by the search text, ignoring accents, and drops the all option', async () => {
    const wrapper = render({
      searchPlaceholder: 'Buscar tipo',
      options: [
        { value: 'a', label: 'Poupança' },
        { value: 'b', label: 'Carteira' },
      ],
    })
    await open(wrapper)

    const input = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    expect(input.placeholder).toBe('Buscar tipo')
    expect(listedOptions()).toHaveLength(3)
    input.value = 'poupanca'
    input.dispatchEvent(new Event('input'))
    await flushPromises()

    expect(listedOptions().map((option) => option.textContent?.trim())).toEqual(['Poupança'])
  })

  it('clears the search text when the list closes', async () => {
    const wrapper = render({ searchPlaceholder: 'Buscar tipo' })
    await open(wrapper)
    const input = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    input.value = 'rec'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(listedOptions()).toHaveLength(1)

    await trigger(wrapper).trigger('click')
    await flushPromises()
    await open(wrapper)

    expect(listedOptions()).toHaveLength(3)
  })
})
