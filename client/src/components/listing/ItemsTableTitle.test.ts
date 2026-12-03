import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { h, nextTick } from 'vue'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import ItemsTableFooter from '@/components/listing/ItemsTableFooter.vue'
import { useCompactViewport } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'

const columns = [
  { field: 'name', header: 'Nome', mobile: 'title' as const },
  { field: 'value', header: 'Valor', align: 'end' as const, mobile: 'value' as const },
  { field: 'note', header: 'Nota', mobile: 'line' as const, mobileClass: 'ml-auto' },
]
const data = [
  { id: 'a', name: 'Aluguel', value: 10, note: 'um' },
  { id: 'b', name: 'Luz', value: 20, note: 'dois' },
]

function render(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const { plugins } = createTestPlugins()
  return mount(ItemsTable, {
    props: { data, totalElements: 2, columns, showStatus: false, title: 'Movimentos', ...props },
    slots: slots as never,
    attachTo: document.body,
    global: { plugins },
  })
}

describe.each([
  ['on the desktop', false],
  ['on the phone', true],
])('ItemsTable with a title %s', (_label, compact) => {
  afterEach(() => {
    useCompactViewport(false)
  })

  function rows(wrapper: ReturnType<typeof render>) {
    return wrapper.findAll(compact ? '[data-layout="compact"] > div.cursor-pointer' : 'tbody tr')
  }

  it('puts the title and its actions in the header of the card, with the footer outside', () => {
    useCompactViewport(compact)
    const wrapper = render(
      { noun: 'movimentos' },
      { 'header-actions': () => h('span', { 'data-slot': 'extra' }, 'Total') },
    )

    const card = wrapper.get('[data-slot="card"], [data-slot="items-cards"]')
    expect(card.get('[data-slot="section-card-header"] h2').text()).toBe('Movimentos')
    expect(card.get('[data-slot="section-card-actions"] [data-slot="extra"]').text()).toBe('Total')
    expect(card.element.contains(wrapper.getComponent(ItemsTableFooter).element)).toBe(false)
  })

  it('has no header actions without the slot', () => {
    useCompactViewport(compact)
    const wrapper = render()

    expect(wrapper.find('[data-slot="section-card-actions"]').exists()).toBe(false)
  })

  it('shows the slot before the body, under the header', () => {
    useCompactViewport(compact)
    const wrapper = render({}, { 'before-body': () => h('p', { 'data-slot': 'before-body' }) })

    expect(
      wrapper.find('[data-slot="section-card-header"] + [data-slot="before-body"]').exists(),
    ).toBe(true)
  })

  it('gives each row its id and makes it reachable by the keyboard on request', async () => {
    useCompactViewport(compact)
    const wrapper = render({
      rowId: (item: { id: string }) => `row-${item.id}`,
      focusableRows: true,
    })

    expect(rows(wrapper).map((row) => row.attributes('id'))).toEqual(['row-a', 'row-b'])
    expect(rows(wrapper).map((row) => row.attributes('tabindex'))).toEqual(['0', '0'])
    await rows(wrapper)[1]!.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('rowSelected')).toEqual([[{ data: data[1], index: 1 }]])
  })

  it('leaves the rows out of the tab order and without id by default', () => {
    useCompactViewport(compact)
    const wrapper = render()

    expect(rows(wrapper)[0]!.attributes('tabindex')).toBeUndefined()
    expect(rows(wrapper)[0]!.attributes('id')).toBeUndefined()
  })

  it('shows the empty message under the header, with the action, and hides the footer', () => {
    useCompactViewport(compact)
    const wrapper = render(
      { data: [], totalElements: 0, emptyMessage: 'Nada aqui' },
      { 'empty-action': () => h('button', 'Criar') },
    )

    const empty = wrapper.get('[data-state="empty"]')
    expect(empty.text()).toContain('Nada aqui')
    expect(empty.get('button').text()).toBe('Criar')
    expect(wrapper.find('tbody').exists()).toBe(false)
    expect(wrapper.findComponent(ItemsTableFooter).exists()).toBe(false)
  })

  it('keeps the skeleton, not the empty message, while it loads', () => {
    useCompactViewport(compact)
    const wrapper = render({ data: [], totalElements: 0, emptyMessage: 'Nada aqui', loading: true })

    expect(wrapper.find('[data-state="empty"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Carregando..."]').exists()).toBe(true)
  })

  it('shows the error with a retry in place of the rows', async () => {
    useCompactViewport(compact)
    const wrapper = render({ errorMessage: 'Falhou', emptyMessage: 'Nada aqui' })

    const error = wrapper.get('[data-state="error"]')
    expect(error.attributes('role')).toBe('alert')
    expect(error.text()).toContain('Falhou')
    expect(wrapper.find('[data-state="empty"]').exists()).toBe(false)
    expect(rows(wrapper)).toHaveLength(0)
    await error.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('keeps the empty state silent without a message', async () => {
    useCompactViewport(compact)
    const wrapper = render({ data: [], totalElements: 0 })
    await nextTick()

    expect(wrapper.find('[data-state="empty"]').exists()).toBe(false)
  })
})

describe('ItemsTable with a title on the desktop', () => {
  it('pads the first and the last column to the edge of the card', () => {
    const wrapper = render()

    expect(wrapper.get('table').classes()).toEqual(
      expect.arrayContaining(['[&_tr>:first-child]:pl-5', '[&_tr>:last-child]:pr-5']),
    )
  })

  it('does not touch the padding of a table without a title', () => {
    const wrapper = render({ title: undefined })

    expect(wrapper.find('[data-slot="section-card-header"]').exists()).toBe(false)
    expect(wrapper.get('table').classes()).not.toContain('[&_tr>:first-child]:pl-5')
  })
})

describe('ItemsTable with a title on the phone', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  it('tells the cells of the card that they are compact and honours the class of the line', () => {
    useCompactViewport(true)
    const wrapper = render(
      {},
      {
        'cell-name': ({ compact }: { compact?: boolean }) => h('i', compact ? 'compacto' : 'cheio'),
        'cell-note': ({ compact }: { compact?: boolean }) => h('b', compact ? 'compacto' : 'cheio'),
      },
    )

    const card = wrapper.get('[data-layout="compact"] > div.cursor-pointer')
    expect(card.get('i').text()).toBe('compacto')
    expect(card.get('b').text()).toBe('compacto')
    expect(card.find('span.ml-auto').exists()).toBe(true)
  })

  it('keeps the plain cards on the phone without a title or a mobile column', () => {
    useCompactViewport(true)
    const plain = render({
      title: undefined,
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'value', header: 'Valor' },
      ],
    })

    expect(plain.find('[data-layout="compact"]').exists()).toBe(false)
  })
})

describe('ItemsTableFooter without the page size', () => {
  it('hides the selector of the size even with many items', () => {
    const { plugins } = createTestPlugins()
    const withSelector = mount(ItemsTableFooter, {
      props: { totalElements: 40, pageSize: 15, currentPage: 0 },
      global: { plugins },
    })
    const without = mount(ItemsTableFooter, {
      props: { totalElements: 40, pageSize: 15, currentPage: 0, hidePageSize: true },
      global: { plugins },
    })

    expect(withSelector.find('[aria-label="Linhas por página"]').exists()).toBe(true)
    expect(without.find('[aria-label="Linhas por página"]').exists()).toBe(false)
    expect(without.text()).toContain('1–15 de 40')
  })
})
