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

  it('turns green when the value is off a default that is not the all option', () => {
    const atDefault = render({ modelValue: 'INCOME', defaultValue: 'INCOME' })
    const offDefault = render({ modelValue: '', defaultValue: 'INCOME' })

    expect(trigger(atDefault).attributes('data-applied')).toBe('false')
    expect(trigger(offDefault).attributes('data-applied')).toBe('true')
  })

  describe('with several options', () => {
    const STATUSES = [
      { value: 'READY', label: 'Prontas' },
      { value: 'PROCESSING', label: 'Processando' },
      { value: 'FAILED', label: 'Com erro' },
      { value: 'SAVED', label: 'Salvas' },
    ]

    function renderMultiple(props: Record<string, unknown> = {}) {
      const wrapper = render({
        label: 'Situação',
        allLabel: 'Todas',
        options: STATUSES,
        multiple: true,
        modelValue: [],
        'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }),
        ...props,
      })
      return wrapper
    }

    function valueText(wrapper: ReturnType<typeof render>) {
      return trigger(wrapper).findAll('span')[1]!.text()
    }

    it('shows the all label when none is chosen, the label for one, both for two and the rest as a number', async () => {
      const wrapper = renderMultiple()
      expect(valueText(wrapper)).toBe('Todas')

      await wrapper.setProps({ modelValue: ['READY'] })
      expect(valueText(wrapper)).toBe('Prontas')

      await wrapper.setProps({ modelValue: ['READY', 'FAILED'] })
      expect(valueText(wrapper)).toBe('Prontas, Com erro')

      await wrapper.setProps({ modelValue: ['READY', 'FAILED', 'SAVED'] })
      expect(valueText(wrapper)).toBe('Prontas +2')
    })

    it('draws a box that is checked for each chosen option and for the all option when none is', async () => {
      const wrapper = renderMultiple({ modelValue: ['FAILED'] })

      await open(wrapper)

      const boxes = [...document.body.querySelectorAll('[data-slot="bar-filter-checkbox"]')]
      expect(boxes).toHaveLength(5)
      expect(boxes.map((box) => box.querySelector('svg') !== null)).toEqual([
        false,
        false,
        false,
        true,
        false,
      ])
      expect(listedOptions().map((option) => option.getAttribute('aria-checked'))).toEqual([
        'false',
        'false',
        'false',
        'true',
        'false',
      ])

      await wrapper.setProps({ modelValue: [] })
      expect(listedOptions()[0]!.getAttribute('aria-checked')).toBe('true')
    })

    it('keeps the list open and applies each click at once', async () => {
      const wrapper = renderMultiple({ modelValue: ['READY'] })
      await open(wrapper)

      listedOptions()[3]!.click()
      await flushPromises()
      listedOptions()[2]!.click()
      await flushPromises()

      expect(wrapper.emitted('update:modelValue')).toEqual([
        [['READY', 'FAILED']],
        [['READY', 'PROCESSING', 'FAILED']],
      ])
      expect(listedOptions()).toHaveLength(5)
    })

    it('emits the chosen options in the order of the list and drops an option that is clicked again', async () => {
      const wrapper = renderMultiple({ modelValue: ['SAVED'] })
      await open(wrapper)

      listedOptions()[1]!.click()
      await flushPromises()
      listedOptions()[4]!.click()
      await flushPromises()

      expect(wrapper.emitted('update:modelValue')).toEqual([[['READY', 'SAVED']], [['READY']]])
    })

    it('does not emit again when the all option is clicked with nothing checked', async () => {
      const wrapper = renderMultiple()
      await open(wrapper)

      listedOptions()[0]!.click()
      await flushPromises()

      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('marks each option as a checkbox for screen readers', async () => {
      const wrapper = renderMultiple({ modelValue: ['READY'] })
      await open(wrapper)

      expect(listedOptions().map((option) => option.getAttribute('role'))).toEqual(
        Array(5).fill('checkbox'),
      )
      expect(listedOptions()[1]!.getAttribute('aria-pressed')).toBeNull()
    })

    it('clears the choice with the all option', async () => {
      const wrapper = renderMultiple({ modelValue: ['READY', 'FAILED'] })
      await open(wrapper)

      listedOptions()[0]!.click()
      await flushPromises()

      expect(wrapper.emitted('update:modelValue')).toEqual([[[]]])
      expect(listedOptions()).toHaveLength(5)
    })

    it('shows the count of each option that has one, in mono at the right', async () => {
      const wrapper = renderMultiple({ counts: { READY: 2, PROCESSING: 0, FAILED: null } })

      await open(wrapper)

      const counts = [...document.body.querySelectorAll('[data-slot="bar-filter-count"]')]
      expect(counts.map((count) => count.textContent?.trim())).toEqual(['2', '0'])
      expect(counts[0]!.classList.contains('font-mono')).toBe(true)
      expect(counts[0]!.classList.contains('ml-auto')).toBe(true)
    })

    it('turns green only when the choice differs from the default set', async () => {
      const wrapper = renderMultiple({ modelValue: ['READY'], defaultValue: ['READY'] })
      expect(trigger(wrapper).attributes('data-applied')).toBe('false')

      await wrapper.setProps({ modelValue: ['READY', 'FAILED'] })
      expect(trigger(wrapper).attributes('data-applied')).toBe('true')

      await wrapper.setProps({ modelValue: ['FAILED'] })
      expect(trigger(wrapper).attributes('data-applied')).toBe('true')

      await wrapper.setProps({ modelValue: [] })
      expect(trigger(wrapper).attributes('data-applied')).toBe('true')
    })
  })
})
