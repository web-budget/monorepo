import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import SearchControls from '@/components/listing/SearchControls.vue'
import i18n from '@/locales'
import { useCompactViewport } from '@/test/crud'

function render(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
  return mount(SearchControls, {
    props: { filter: '', status: 'ACTIVE', ...props },
    slots,
    attachTo: document.body,
    global: { plugins: [i18n] },
  })
}

function buttonWithText(wrapper: ReturnType<typeof render>, text: string) {
  const button = wrapper
    .findAll('button')
    .find((candidate) => candidate.text().replace(/\s+\d+$/, '') === text)
  if (!button) {
    throw new Error(`no button "${text}"`)
  }
  return button
}

describe('SearchControls', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  it('lists the most used status first and ends with all', () => {
    const wrapper = render()

    expect(wrapper.findAll('[aria-pressed]').map((button) => button.text())).toEqual([
      'Ativos',
      'Inativos',
      'Todos',
    ])
  })

  it('shows no tabs, not even an empty strip, when there are no statuses', () => {
    const wrapper = render({ statusOptions: [] })

    expect(wrapper.find('[aria-pressed]').exists()).toBe(false)
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
  })

  it('keeps the slot beside the search when there are no statuses', () => {
    const wrapper = mount(SearchControls, {
      props: { filter: '', status: 'ACTIVE', statusOptions: [] },
      slots: { default: '<span data-slot="extra">Tipo</span>' },
      global: { plugins: [i18n] },
    })

    expect(wrapper.find('[aria-pressed]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="extra"]').text()).toBe('Tipo')
  })

  it('marks the current status as pressed', () => {
    const wrapper = render({ status: 'INACTIVE' })

    expect(buttonWithText(wrapper, 'Inativos').attributes('aria-pressed')).toBe('true')
    expect(buttonWithText(wrapper, 'Ativos').attributes('aria-pressed')).toBe('false')
  })

  it('emits the new status and a filter change when a status is picked', async () => {
    const wrapper = render()

    await buttonWithText(wrapper, 'Todos').trigger('click')

    expect(wrapper.emitted('update:status')).toEqual([['ALL']])
    expect(wrapper.emitted('onFilterChange')).toHaveLength(1)
  })

  it('shows the count of each status that has one', () => {
    const wrapper = render({ counts: { ACTIVE: 4, INACTIVE: 0, ALL: null } })

    expect(wrapper.findAll('[data-slot="status-count"]').map((count) => count.text())).toEqual([
      '4',
      '0',
    ])
  })

  it('emits update:filter while typing without searching', async () => {
    const wrapper = render({ placeholder: 'Buscar por nome' })

    await wrapper.find('input').setValue('abc')
    await wrapper.find('input').setValue('abcd')

    expect(wrapper.emitted('update:filter')).toEqual([['abc'], ['abcd']])
    expect(wrapper.find('input').attributes('placeholder')).toBe('Buscar por nome')
    expect(wrapper.emitted('onFilterChange')).toBeUndefined()
  })

  it('searches immediately on Enter', async () => {
    const wrapper = render()

    await wrapper.find('input').trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('onFilterChange')).toHaveLength(1)
    expect(wrapper.emitted('update:status')).toBeUndefined()
  })

  it('searches when the search button is clicked', async () => {
    const wrapper = render()

    await wrapper.find('button[aria-label="Buscar"]').trigger('click')

    expect(wrapper.emitted('onFilterChange')).toHaveLength(1)
    expect(wrapper.emitted('update:status')).toBeUndefined()
  })

  it('follows the filter the parent sets', async () => {
    const wrapper = render({ filter: 'abc' })

    await wrapper.setProps({ filter: 'xyz' })

    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('xyz')
  })

  it('offers to clear the text only while there is text', async () => {
    const wrapper = render()
    expect(wrapper.find('button[aria-label="Limpar filtro"]').exists()).toBe(false)

    await wrapper.find('input').setValue('abc')

    expect(wrapper.find('button[aria-label="Limpar filtro"]').exists()).toBe(true)
  })

  it('clears the text without touching the status', async () => {
    const wrapper = render({ status: 'ALL', filter: 'abc' })

    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')

    expect(wrapper.emitted('update:filter')).toEqual([['']])
    expect(wrapper.emitted('update:status')).toBeUndefined()
    expect(wrapper.emitted('onFilterReset')).toHaveLength(1)
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')
  })

  it('makes the field 40px tall and growing from 220px, as one group with the search button', () => {
    const wrapper = render()

    const form = wrapper.find('form[role="search"]')
    expect(form.classes()).toEqual(expect.arrayContaining(['flex-1', 'md:basis-55']))
    expect(form.classes()).not.toContain('max-w-2xl')
    const group = form.find('div')
    expect(group.classes()).toContain('h-10')
    expect(wrapper.find('input').classes()).toContain('text-[15px]')
  })

  it('puts the magnifier at the end of the field as the only search button, and no text button', () => {
    const wrapper = render({ filter: 'abc' })

    const buttons = wrapper.find('form').findAll('button')
    expect(buttons.map((button) => button.attributes('aria-label'))).toEqual([
      'Limpar filtro',
      'Buscar',
    ])
    const search = buttons[1]!
    expect(search.attributes('type')).toBe('submit')
    expect(search.text()).toBe('')
    expect(search.find('svg').exists()).toBe(true)
    expect(search.classes()).toEqual(expect.arrayContaining(['border-l', 'bg-muted']))
    expect(wrapper.findAll('button').filter((button) => button.text() === 'Buscar')).toHaveLength(0)
    const start = wrapper.find('input').element.compareDocumentPosition(search.element)
    expect(start & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('searches once when the form is submitted', async () => {
    const wrapper = render()

    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('onFilterChange')).toHaveLength(1)
  })

  it('renders custom status options', () => {
    const wrapper = render({ statusOptions: [{ label: 'status.active', value: 'ACTIVE' }] })

    expect(wrapper.findAll('[aria-pressed]')).toHaveLength(1)
  })

  describe('bar', () => {
    function limpar(wrapper: ReturnType<typeof render>) {
      return buttonWithText(wrapper, 'Limpar')
    }

    it('sits in a card with 16px of padding', () => {
      const wrapper = render()

      const card = wrapper.find('[data-slot="filter-card"]')
      expect(card.exists()).toBe(true)
      expect(card.classes()).toContain('p-4')
    })

    it('lays out the tabs, the slot, the search and Limpar in that order', () => {
      const wrapper = render({}, { default: '<span data-slot="extra">Tipo</span>' })

      const tabs = wrapper.find('[role="group"]').element
      const extra = wrapper.find('[data-slot="extra"]').element
      const search = wrapper.find('form').element
      const clear = limpar(wrapper).element
      const follows = (first: Element, second: Element) =>
        Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
      expect(follows(tabs, extra)).toBe(true)
      expect(follows(extra, search)).toBe(true)
      expect(follows(search, clear)).toBe(true)
    })

    it('puts the search and Limpar in the same row, with the slot above them on a phone', () => {
      useCompactViewport(true)
      const wrapper = render({}, { default: '<span data-slot="extra">Tipo</span>' })

      const searchRow = wrapper.find('form').element.parentElement!
      expect(searchRow.contains(limpar(wrapper).element)).toBe(true)
      expect(searchRow.classList.contains('md:contents')).toBe(true)
      expect(wrapper.find('[data-slot="extra"]').element.parentElement!.classList).toContain(
        'md:contents',
      )
    })

    it('leaves Limpar visible but off while the bar is at its default', () => {
      const wrapper = render()

      expect(limpar(wrapper).attributes('disabled')).toBeDefined()
      expect(limpar(wrapper).find('svg').exists()).toBe(true)
    })

    it('turns Limpar on with text in the search', async () => {
      const wrapper = render()

      await wrapper.find('input').setValue('abc')

      expect(limpar(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('turns Limpar on with a status other than the first tab', () => {
      const wrapper = render({ status: 'ALL' })

      expect(limpar(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('takes the default status from the prop when it is not the first tab', async () => {
      const wrapper = render({ status: 'ALL', defaultStatus: 'ALL' })

      expect(limpar(wrapper).attributes('disabled')).toBeDefined()
      await wrapper.setProps({ status: 'ACTIVE' })
      expect(limpar(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('turns Limpar on when the parent says a filter is off its default', async () => {
      const wrapper = render({ dirty: true })

      expect(limpar(wrapper).attributes('disabled')).toBeUndefined()
      await wrapper.setProps({ dirty: false })
      expect(limpar(wrapper).attributes('disabled')).toBeDefined()
    })

    it('stays off without tabs until there is something to clear', async () => {
      const wrapper = render({ statusOptions: [], status: 'ALL' })

      expect(limpar(wrapper).attributes('disabled')).toBeDefined()
      await wrapper.find('input').setValue('abc')
      expect(limpar(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('resets the text and the status and emits one reset, without searching by itself', async () => {
      const wrapper = render({ status: 'ALL', filter: 'abc' })

      await limpar(wrapper).trigger('click')

      expect(wrapper.emitted('update:filter')).toEqual([['']])
      expect(wrapper.emitted('update:status')).toEqual([['ACTIVE']])
      expect(wrapper.emitted('reset')).toHaveLength(1)
      expect(wrapper.emitted('onFilterChange')).toBeUndefined()
      expect(wrapper.emitted('onFilterReset')).toBeUndefined()
      expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')
    })

    it('resets to the default status given by the prop', async () => {
      const wrapper = render({ status: 'ACTIVE', defaultStatus: 'ALL' })

      await limpar(wrapper).trigger('click')

      expect(wrapper.emitted('update:status')).toEqual([['ALL']])
    })

    it('resets without a status change when there are no tabs', async () => {
      const wrapper = render({ statusOptions: [], filter: 'abc' })

      await limpar(wrapper).trigger('click')

      expect(wrapper.emitted('update:status')).toBeUndefined()
      expect(wrapper.emitted('reset')).toHaveLength(1)
    })

    it('can render inside another card, without its own card or Limpar', () => {
      const wrapper = render({ embedded: true })

      expect(wrapper.find('[data-slot="filter-card"]').exists()).toBe(false)
      expect(wrapper.findAll('button').some((button) => button.text() === 'Limpar')).toBe(false)
      expect(wrapper.find('form').exists()).toBe(true)
    })
  })

  describe('with filters, an advanced-filters button and tags', () => {
    const slots = {
      filters: '<span data-slot="bar-filters">Origem</span>',
      advanced: '<button data-slot="advanced">Filtros avançados</button>',
      chips: '<span data-slot="chip">Valor</span>',
    }

    function follows(first: Element, second: Element) {
      return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
    }

    afterEach(() => {
      useCompactViewport(false)
    })

    it('lays out the search, the filters, the advanced button, Limpar and the tags in that order on a desktop', () => {
      const wrapper = render({ statusOptions: [] }, slots)

      const search = wrapper.find('form').element
      const filters = wrapper.find('[data-slot="bar-filters"]')
      const advanced = wrapper.find('[data-slot="advanced"]').element
      const clear = buttonWithText(wrapper, 'Limpar')
      const row = wrapper.find('[data-slot="filter-chips-row"]')
      expect(follows(search, filters.element)).toBe(true)
      expect(follows(filters.element, advanced)).toBe(true)
      expect(follows(advanced, clear.element)).toBe(true)
      expect(follows(clear.element, row.element)).toBe(true)
      expect(filters.element.parentElement!.classList).toContain('md:contents')
      expect(row.classes()).toEqual(expect.arrayContaining(['empty:hidden', 'md:basis-full']))
      expect(row.find('[data-slot="chip"]').exists()).toBe(true)
      expect(row.text()).not.toContain('Limpar')
    })

    it('puts the advanced button beside the search on a phone, and Limpar after the tags only when something is off', async () => {
      useCompactViewport(true)
      const wrapper = render({ statusOptions: [] }, slots)

      const searchRow = wrapper.find('form').element.parentElement!
      expect(searchRow.contains(wrapper.find('[data-slot="advanced"]').element)).toBe(true)
      expect(searchRow.querySelectorAll('button')).toHaveLength(2)
      expect(wrapper.findAll('button').filter((button) => button.text() === 'Limpar')).toHaveLength(
        0,
      )

      await wrapper.setProps({ dirty: true })

      const row = wrapper.find('[data-slot="filter-chips-row"]')
      expect(searchRow.contains(buttonWithText(wrapper, 'Limpar').element)).toBe(false)
      expect(row.element.contains(buttonWithText(wrapper, 'Limpar').element)).toBe(true)
      expect(
        follows(row.find('[data-slot="chip"]').element, buttonWithText(wrapper, 'Limpar').element),
      ).toBe(true)
      await buttonWithText(wrapper, 'Limpar').trigger('click')
      expect(wrapper.emitted('reset')).toHaveLength(1)
    })

    it('clears from beside the search on a phone when there are no tags', async () => {
      useCompactViewport(true)
      const wrapper = render({ filter: 'abc' })

      expect(
        wrapper
          .find('form')
          .element.parentElement!.contains(buttonWithText(wrapper, 'Limpar').element),
      ).toBe(true)
      await buttonWithText(wrapper, 'Limpar').trigger('click')

      expect(wrapper.emitted('reset')).toHaveLength(1)
    })

    it('keeps the tags row out when there are no tags and nothing to clear on a desktop', () => {
      const wrapper = render({ statusOptions: [] }, { filters: slots.filters })

      expect(wrapper.find('[data-slot="filter-chips-row"]').exists()).toBe(false)
    })
  })

  describe('without the search', () => {
    afterEach(() => {
      useCompactViewport(false)
    })

    it('shows only the slot and Limpar, which still clears', async () => {
      const wrapper = render(
        { statusOptions: [], searchable: false, dirty: true },
        { default: '<span data-slot="extra">Período</span>' },
      )

      expect(wrapper.find('form').exists()).toBe(false)
      expect(wrapper.find('input').exists()).toBe(false)
      expect(wrapper.find('[data-slot="extra"]').exists()).toBe(true)
      await buttonWithText(wrapper, 'Limpar').trigger('click')
      expect(wrapper.emitted('reset')).toHaveLength(1)
    })

    it('leaves Limpar to the end of the bar on a phone, only when something is off, with no empty row before it', async () => {
      useCompactViewport(true)
      const wrapper = render(
        { statusOptions: [], searchable: false },
        { default: '<span data-slot="extra">Período</span>' },
      )

      expect(wrapper.findAll('button')).toHaveLength(0)
      expect(
        wrapper.find('[data-slot="extra"]').element.parentElement!.nextElementSibling!.tagName,
      ).toBe('DIV')
      expect(wrapper.find('[data-slot="filter-chips-row"]').exists()).toBe(true)

      await wrapper.setProps({ dirty: true })

      expect(buttonWithText(wrapper, 'Limpar').exists()).toBe(true)
    })
  })
})
