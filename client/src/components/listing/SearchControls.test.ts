import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchControls from '@/components/listing/SearchControls.vue'
import i18n from '@/locales'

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
})
