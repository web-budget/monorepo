import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import {
  MINIMUM_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  type ItemsTableColumn,
} from '@/components/listing/itemsTable'
import ItemsTable from '@/components/listing/ItemsTable.vue'
import { Select } from '@/components/ui/select'
import { createTestPlugins } from '@/test/mounting'
import { useCompactViewport } from '@/test/crud'

const columns: ItemsTableColumn[] = [
  { field: 'name', header: 'Nome', sortable: true },
  { field: 'bank', header: 'Banco' },
]

const data = [
  { id: '1', active: true, name: 'Main', bank: 'ACME' },
  { id: '2', active: false, name: 'Savings', bank: 'Other' },
]

function render(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const { plugins } = createTestPlugins({
    routes: [{ path: '/items/:id', name: 'items.detail', component: { render: () => h('div') } }],
  })
  return mount(ItemsTable, {
    props: { data, totalElements: 2, columns, ...props },
    slots: slots as never,
    global: { plugins },
  })
}

function headerButton(wrapper: ReturnType<typeof render>, text: string) {
  const button = wrapper.findAll('th button').find((candidate) => candidate.text() === text)
  if (!button) {
    throw new Error(`no header "${text}"`)
  }
  return button
}

describe('ItemsTable', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  it('renders the headers with the status first, the badges and the cells', () => {
    const wrapper = render()

    expect(wrapper.findAll('th').map((header) => header.text())).toEqual([
      'Situação',
      'Nome',
      'Banco',
    ])
    const firstRow = wrapper.findAll('tbody tr')[0]!
    expect(firstRow.findAll('td')[0]!.text()).toBe('Ativo')
    expect(firstRow.findAll('td')[1]!.text()).toBe('Main')
    expect(firstRow.text()).toContain('Ativo')
    expect(firstRow.text()).toContain('Main')
    expect(firstRow.text()).toContain('ACME')
    expect(wrapper.findAll('tbody tr')[1]!.text()).toContain('Inativo')
  })

  it('tints the picked rows without losing the highlight of the marked ones', () => {
    const wrapper = render({
      markedRow: (item: { id: string }) => item.id === '1',
      pickedRow: (item: { id: string }) => item.id === '1',
    })

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.attributes('data-picked')).toBe('true')
    expect(rows[0]!.attributes('data-state')).toBe('selected')
    expect(rows[0]!.classes()).toContain('bg-accent')
    expect(rows[0]!.classes()).toContain('cursor-pointer')
    expect(rows[1]!.attributes('data-picked')).toBeUndefined()
    expect(rows[1]!.classes()).not.toContain('bg-accent')
  })

  it('hides the status column when asked to', () => {
    const wrapper = render({ showStatus: false })

    expect(wrapper.findAll('th').map((header) => header.text())).toEqual(['Nome', 'Banco'])
    expect(wrapper.text()).not.toContain('Ativo')
  })

  it('renders a custom cell through the cell slot', () => {
    const wrapper = render(
      {},
      {
        'cell-bank': ({ item, value }: { item: { name: string }; value: string }) =>
          h('em', `${item.name}:${value}`),
      },
    )

    expect(wrapper.find('tbody em').text()).toBe('Main:ACME')
  })

  it('aligns and sets in mono the columns that ask for it', () => {
    const wrapper = render({
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'bank', header: 'Banco', align: 'end', mono: true },
      ],
    })

    const cell = wrapper.findAll('tbody tr')[0]!.findAll('td')[2]!
    expect(cell.classes()).toEqual(expect.arrayContaining(['text-right', 'font-mono']))
    expect(wrapper.findAll('th')[2]!.classes()).toContain('text-right')
  })

  it('renders an actions column through the actions slot without selecting the row', async () => {
    const wrapper = render(
      {},
      { actions: ({ item }: { item: { id: string } }) => h('button', { class: 'act' }, item.id) },
    )

    expect(wrapper.findAll('th').pop()!.text()).toBe('Ações')
    await wrapper.find('button.act').trigger('click')

    expect(wrapper.emitted('rowSelected')).toBeUndefined()
  })

  it('has no actions column without the actions slot', () => {
    expect(render().text()).not.toContain('Ações')
  })

  it('emits rowSelected with the item and its index', async () => {
    const wrapper = render()

    await wrapper.findAll('tbody tr')[1]!.trigger('click')

    expect(wrapper.emitted('rowSelected')).toEqual([[{ data: data[1], index: 1 }]])
  })

  it('links the first column to the detail without selecting the row twice', async () => {
    const wrapper = render({ detailRoute: 'items.detail' })

    const link = wrapper.findAll('tbody tr')[0]!.find('a')
    expect(link.text()).toBe('Main')
    expect(link.attributes('href')).toBe('/items/1')

    await link.trigger('click')

    expect(wrapper.emitted('rowSelected')).toBeUndefined()
  })

  it('links the column the table is told to, with the slot content inside the link', () => {
    const wrapper = render(
      { detailRoute: 'items.detail', linkField: 'bank' },
      { 'cell-bank': ({ value }: { value: string }) => h('em', value) },
    )

    const row = wrapper.findAll('tbody tr')[0]!
    expect(row.find('a em').text()).toBe('ACME')
    expect(row.findAll('a')).toHaveLength(1)
  })

  it('does not link anything without a detail route', () => {
    expect(render().find('tbody a').exists()).toBe(false)
  })

  it('cycles a sortable column through ascending, descending and back to the default', async () => {
    const wrapper = render()
    const nameHeader = () => wrapper.findAll('th').find((header) => header.text() === 'Nome')!

    expect(nameHeader().attributes('aria-sort')).toBe('none')

    await headerButton(wrapper, 'Nome').trigger('click')
    expect(nameHeader().attributes('aria-sort')).toBe('ascending')

    await headerButton(wrapper, 'Nome').trigger('click')
    expect(nameHeader().attributes('aria-sort')).toBe('descending')

    await headerButton(wrapper, 'Nome').trigger('click')
    expect(nameHeader().attributes('aria-sort')).toBe('none')

    expect(wrapper.emitted('tableSorted')).toEqual([
      [{ sortField: 'name', sortOrder: 'asc' }],
      [{ sortField: 'name', sortOrder: 'desc' }],
      [{ sortField: 'createdOn', sortOrder: 'desc' }],
    ])
  })

  describe('the sort icon', () => {
    it('shows the icon on every sortable column by default', () => {
      const wrapper = render()

      expect(headerButton(wrapper, 'Nome').find('svg').exists()).toBe(true)
    })

    it('shows the icon only on the sorted column when asked to', async () => {
      const wrapper = render({ activeSortIconOnly: true })

      expect(headerButton(wrapper, 'Nome').find('svg').exists()).toBe(false)

      await headerButton(wrapper, 'Nome').trigger('click')

      expect(headerButton(wrapper, 'Nome').find('svg').exists()).toBe(true)
    })
  })

  describe('the sort given by the parent', () => {
    it('shows the column and the direction of the sort', () => {
      const wrapper = render({ sortedField: 'name', sortedOrder: 'desc' })

      expect(
        wrapper
          .findAll('th')
          .find((header) => header.text() === 'Nome')!
          .attributes('aria-sort'),
      ).toBe('descending')
    })

    it('shows the creation order too when the table only marks the sorted column', () => {
      const wrapper = render({
        activeSortIconOnly: true,
        sortedField: 'createdOn',
        sortedOrder: 'desc',
        columns: [{ field: 'createdOn', header: 'Data', sortable: true }],
      })

      expect(wrapper.find('th[aria-sort="descending"]').text()).toContain('Data')
    })

    it('shows no sort for the default order', () => {
      const wrapper = render({ sortedField: 'createdOn', sortedOrder: 'desc' })

      expect(
        wrapper.findAll('th').every((header) => header.attributes('aria-sort') !== 'ascending'),
      ).toBe(true)
      expect(wrapper.find('[aria-sort="descending"]').exists()).toBe(false)
    })

    it('sorts a field given alone in the default direction', () => {
      const wrapper = render({ sortedField: 'name' })

      expect(
        wrapper
          .findAll('th')
          .find((header) => header.text() === 'Nome')!
          .attributes('aria-sort'),
      ).toBe('descending')
    })

    it('follows the sort when the parent changes it', async () => {
      const wrapper = render({ sortedField: 'createdOn', sortedOrder: 'desc' })

      await wrapper.setProps({ sortedField: 'name', sortedOrder: 'asc' })

      expect(
        wrapper
          .findAll('th')
          .find((header) => header.text() === 'Nome')!
          .attributes('aria-sort'),
      ).toBe('ascending')
    })
  })

  it('sorts by the status column', async () => {
    const wrapper = render()

    await headerButton(wrapper, 'Situação').trigger('click')

    expect(wrapper.emitted('tableSorted')).toEqual([[{ sortField: 'active', sortOrder: 'asc' }]])
  })

  it('does not make a column sortable unless it says so', () => {
    const wrapper = render()

    expect(wrapper.findAll('th button').map((button) => button.text())).toEqual([
      'Situação',
      'Nome',
    ])
  })

  it('falls back to the plain empty text when nothing else explains the empty list', () => {
    const wrapper = render({ data: [], totalElements: 0 })

    expect(wrapper.text()).toContain('Nenhum registro encontrado')
    expect(wrapper.text()).toContain('0–0 de 0')
  })

  it('shows loading placeholders while loading with no data', () => {
    const wrapper = render({ data: [], totalElements: 0, loading: true })

    expect(wrapper.findAll('tbody tr[aria-label="Carregando..."]')).toHaveLength(3)
    expect(wrapper.text()).not.toContain('Nenhum registro encontrado')
  })

  it('keeps the rows visible while reloading', () => {
    const wrapper = render({ loading: true })

    expect(wrapper.text()).toContain('Main')
    expect(wrapper.find('tbody').classes()).toContain('opacity-60')
  })

  it('does not dim the rows when not loading', () => {
    expect(render().find('tbody').classes()).not.toContain('opacity-60')
  })

  it('reports the range of the current page', () => {
    const wrapper = render({ totalElements: 100, currentPage: 1 })

    expect(wrapper.text()).toContain('26–50 de 100')
  })

  it('caps the range at the last record', () => {
    const wrapper = render({ totalElements: 40, currentPage: 1 })

    expect(wrapper.text()).toContain('26–40 de 40')
  })

  it('labels the status in the masculine by default and in the feminine on request', () => {
    const masculine = render()
    const feminine = render({ feminineStatus: true })

    expect(masculine.findAll('tbody [data-slot="badge"]').map((badge) => badge.text())).toEqual([
      'Ativo',
      'Inativo',
    ])
    expect(feminine.findAll('tbody [data-slot="badge"]').map((badge) => badge.text())).toEqual([
      'Ativa',
      'Inativa',
    ])
  })

  it('keeps the feminine status labels on the cards of the phone', () => {
    useCompactViewport(true)

    const wrapper = render({ feminineStatus: true })

    expect(wrapper.text()).toContain('Ativa')
    expect(wrapper.text()).toContain('Inativa')
  })

  it('shows the summary it gets instead of the range, keeping the pagination', () => {
    const wrapper = render({
      totalElements: 100,
      currentPage: 1,
      summary: '100 carteiras encontradas para “abc”',
    })

    expect(wrapper.text()).toContain('100 carteiras encontradas para “abc”')
    expect(wrapper.text()).not.toContain('26–50 de 100')
    expect(wrapper.find('nav[aria-label="pagination"], [data-slot="pagination"]').exists()).toBe(
      true,
    )
  })

  it('gives the cells 48px of height and 16px at the sides, with 15px text, and the header 40px', () => {
    const wrapper = render()

    const cell = wrapper.find('td')
    expect(cell.classes()).toEqual(expect.arrayContaining(['h-12', 'px-4', 'text-[15px]']))
    const head = wrapper.find('th')
    expect(head.classes()).toEqual(expect.arrayContaining(['h-10', 'px-4']))
  })

  it('emits a zero-based page when a page number is clicked', async () => {
    const wrapper = render({ totalElements: 100 })

    const pageThree = wrapper.findAll('button').find((button) => button.text() === '3')!
    await pageThree.trigger('click')

    expect(wrapper.emitted('pageChanged')).toEqual([[{ currentPage: 2, pageSize: 25 }]])
  })

  it('goes to the next page', async () => {
    const wrapper = render({ totalElements: 100 })

    await wrapper.find('button[aria-label="Próxima página"]').trigger('click')

    expect(wrapper.emitted('pageChanged')).toEqual([[{ currentPage: 1, pageSize: 25 }]])
  })

  it('shows an ellipsis when there are many pages', () => {
    const wrapper = render({ totalElements: 300 })

    expect(wrapper.find('[data-slot="pagination-ellipsis"]').exists()).toBe(true)
  })

  it('labels the page buttons and the ellipsis in Portuguese for screen readers', () => {
    const wrapper = render({ totalElements: 300 })

    const items = wrapper.findAll('[data-slot="pagination-item"]')
    expect(items.map((item) => item.attributes('aria-label'))).toEqual(
      items.map((item) => `Página ${item.text()}`),
    )
    expect(wrapper.get('[data-slot="pagination-ellipsis"]').text()).toBe('Mais páginas')
  })

  function pageNumbers(wrapper: ReturnType<typeof render>) {
    return wrapper.findAll('[data-slot="pagination-item"]').map((item) => item.text())
  }

  function hasNavigationButtons(wrapper: ReturnType<typeof render>) {
    return ['Primeira página', 'Página anterior', 'Próxima página', 'Última página'].every(
      (label) => wrapper.find(`button[aria-label="${label}"]`).exists(),
    )
  }

  it('shows the edges and the neighbours of the current page on wide screens', () => {
    const wrapper = render({ totalElements: 250, currentPage: 3 })

    expect(hasNavigationButtons(wrapper)).toBe(true)
    expect(pageNumbers(wrapper)).toEqual(['1', '2', '3', '4', '5', '10'])
  })

  it('shows only the current page between the navigation buttons on compact screens', () => {
    useCompactViewport(true)
    const wrapper = render({ totalElements: 120, currentPage: 3 })

    expect(hasNavigationButtons(wrapper)).toBe(true)
    expect(pageNumbers(wrapper)).toEqual(['4'])
  })

  it('goes back to the first page when the page size changes', () => {
    const wrapper = render({ totalElements: 100, currentPage: 3 })

    wrapper.getComponent(Select).vm.$emit('update:modelValue', '50')

    expect(wrapper.emitted('pageChanged')).toEqual([[{ currentPage: 0, pageSize: 50 }]])
  })

  it('offers 25, 50 and 100 rows per page, the smallest being the default', () => {
    expect(PAGE_SIZE_OPTIONS).toEqual([25, 50, 100])
    expect(PAGE_SIZE_OPTIONS[0]).toBe(MINIMUM_PAGE_SIZE)
  })

  it('offers the page size even when every record fits in one page', () => {
    expect(render({ totalElements: 2 }).findComponent(Select).exists()).toBe(true)
    expect(render({ totalElements: 26 }).findComponent(Select).exists()).toBe(true)
  })
})

describe('ItemsTable on a small screen', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  function renderCompact(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
    useCompactViewport(true)
    return render(props, slots)
  }

  it('lists the records as cards instead of a table', () => {
    const wrapper = renderCompact()

    expect(wrapper.find('table').exists()).toBe(false)
    const cards = wrapper.findAll('[data-slot="items-cards"] > [data-slot="card"]')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.text()).toContain('Main')
    expect(cards[0]!.text()).toContain('Ativo')
    expect(cards[0]!.text()).toContain('Banco')
    expect(cards[0]!.text()).toContain('ACME')
    expect(cards[1]!.text()).toContain('Inativo')
  })

  it('leaves the status out of the card when the table has none', () => {
    const wrapper = renderCompact({ showStatus: false })

    expect(wrapper.text()).not.toContain('Ativo')
  })

  it('renders the cell slots, the actions and the link on the card', async () => {
    const wrapper = renderCompact(
      { detailRoute: 'items.detail' },
      {
        'cell-bank': ({ value }: { value: string }) => h('em', value),
        actions: ({ item }: { item: { id: string } }) => h('button', { class: 'act' }, item.id),
      },
    )

    const card = wrapper.findAll('[data-slot="items-cards"] > [data-slot="card"]')[0]!
    expect(card.find('a').attributes('href')).toBe('/items/1')
    expect(card.find('em').text()).toBe('ACME')

    await card.find('button.act').trigger('click')
    await card.find('a').trigger('click')
    expect(wrapper.emitted('rowSelected')).toBeUndefined()

    await card.trigger('click')
    expect(wrapper.emitted('rowSelected')).toEqual([[{ data: data[0], index: 0 }]])
  })

  it('renders the title as plain text without a detail route, through its cell slot', () => {
    const wrapper = renderCompact(
      {},
      { 'cell-name': ({ value }: { value: string }) => h('strong', value) },
    )

    const card = wrapper.findAll('[data-slot="items-cards"] > [data-slot="card"]')[0]!
    expect(card.find('a').exists()).toBe(false)
    expect(card.find('strong').text()).toBe('Main')
  })

  it('marks the highlighted cards', () => {
    const wrapper = renderCompact({ markedRow: (item: { id: string }) => item.id === '2' })

    const cards = wrapper.findAll('[data-slot="items-cards"] > [data-slot="card"]')
    expect(cards[0]!.classes().join(' ')).not.toContain('inset')
    expect(cards[1]!.classes().join(' ')).toContain('inset')
  })

  it('tints the picked cards and lets the highlight stay', () => {
    const wrapper = renderCompact({
      markedRow: (item: { id: string }) => item.id === '2',
      pickedRow: (item: { id: string }) => item.id === '2',
    })

    const cards = wrapper.findAll('[data-slot="items-cards"] > [data-slot="card"]')
    expect(cards[0]!.attributes('data-picked')).toBeUndefined()
    expect(cards[1]!.attributes('data-picked')).toBe('true')
    expect(cards[1]!.classes()).toContain('bg-accent')
    expect(cards[1]!.classes().join(' ')).toContain('inset')
  })

  it('shows placeholders while loading and no cards for an empty list', () => {
    const loading = renderCompact({ data: [], totalElements: 0, loading: true })
    expect(loading.findAll('[aria-label="Carregando..."]')).toHaveLength(3)

    const empty = renderCompact({ data: [], totalElements: 0 })
    expect(empty.findAll('[data-slot="items-cards"] > [data-slot="card"]')).toHaveLength(0)
  })

  it('has no secondary details for a table with a single column', () => {
    const wrapper = renderCompact({ columns: [{ field: 'name', header: 'Nome' }] })

    expect(wrapper.find('dl').exists()).toBe(false)
  })

  it('sets the numeric details in mono', () => {
    const wrapper = renderCompact({
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'bank', header: 'Banco', mono: true },
      ],
    })

    expect(wrapper.find('dd').classes()).toContain('font-mono')
  })

  it('lets a wide detail take the whole row of the card', () => {
    const wrapper = renderCompact({
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'bank', header: 'Banco' },
        { field: 'type', header: 'Tipo', wide: true },
      ],
    })

    const [bank, type] = wrapper.findAll('dl > div')
    expect(bank!.classes()).not.toContain('col-span-2')
    expect(type!.classes()).toContain('col-span-2')
  })
})

describe('ItemsTable column span', () => {
  const emptyCell = (wrapper: ReturnType<typeof render>) =>
    wrapper.find('tbody td').attributes('colspan')

  it('spans the status, data and actions columns', () => {
    const wrapper = render({ data: [], totalElements: 0 }, { actions: () => h('span') })

    expect(emptyCell(wrapper)).toBe('4')
  })

  it('spans only the data columns when there is no status and no actions', () => {
    const wrapper = render({ data: [], totalElements: 0, showStatus: false })

    expect(emptyCell(wrapper)).toBe('2')
  })
})

describe('ItemsTable pagination label', () => {
  it('names the pagination in the language of the interface', () => {
    expect(render().find('nav[aria-label="Paginação"]').exists()).toBe(true)
  })
})

describe('ItemsTable pagination noun', () => {
  it('names what is being counted in the range', () => {
    const wrapper = render({ noun: 'movimentos' })

    expect(wrapper.text()).toContain('1–2 de 2 movimentos')
  })
})

describe('ItemsTable with a custom default sort', () => {
  it('goes from descending back to ascending instead of dropping the sort', async () => {
    const wrapper = render({ defaultSortField: 'name' })
    const button = headerButton(wrapper, 'Nome')

    await button.trigger('click')
    await button.trigger('click')
    await button.trigger('click')

    expect(wrapper.emitted('tableSorted')).toEqual([
      [{ sortField: 'name', sortOrder: 'asc' }],
      [{ sortField: 'name', sortOrder: 'desc' }],
      [{ sortField: 'name', sortOrder: 'asc' }],
    ])
  })
})

describe('ItemsTable without footer', () => {
  it('leaves out the range and the pagination when asked', () => {
    const wrapper = render({ hideFooter: true })

    expect(wrapper.text()).not.toContain('1–2 de 2')
    expect(wrapper.find('nav[aria-label="pagination"], [data-slot="pagination"]').exists()).toBe(
      false,
    )
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })
})
describe('ItemsTable compact cards driven by the mobile columns', () => {
  const mobileColumns: ItemsTableColumn[] = [
    { field: 'name', header: 'Nome', mobile: 'title' },
    { field: 'amount', header: 'Valor', mobile: 'value' },
    { field: 'dueDate', header: 'Vencimento', mobile: 'line' },
    { field: 'note', header: 'Nota', mobile: 'line', mobileLabel: false },
    { field: 'bank', header: 'Banco', mobile: 'hide' },
  ]
  const rows = [
    { id: '1', name: 'Água', amount: '96,12', dueDate: '25/11', note: 'urgente', bank: 'ACME' },
    { id: '2', name: 'Luz', amount: '50,00', dueDate: '26/11', note: 'normal', bank: 'Other' },
  ]
  const cardSelector = '[data-layout="compact"] > div'

  function renderCards(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
    useCompactViewport(true)
    return render({ data: rows, columns: mobileColumns, ...props }, slots)
  }

  afterEach(() => {
    useCompactViewport(false)
  })

  it('shows the title, the value and the labelled lines of each record', () => {
    const wrapper = renderCards()

    const cards = wrapper.findAll(cardSelector)
    expect(cards).toHaveLength(2)
    expect(cards[0]!.text()).toContain('Água')
    expect(cards[0]!.text()).toContain('96,12')
    expect(cards[0]!.text()).toContain('Vencimento: 25/11')
    expect(cards[0]!.text()).toContain('urgente')
    expect(cards[0]!.text()).not.toContain('Nota:')
    expect(cards[0]!.text()).not.toContain('ACME')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('puts the before-title slot beside the title, outside the detail link', () => {
    const wrapper = renderCards(
      { detailRoute: 'items.detail' },
      { 'before-title': '<button data-slot="leading">pick</button>' },
    )

    const leading = wrapper.find('[data-slot="leading"]')
    expect(leading.exists()).toBe(true)
    expect(leading.element.closest('a')).toBeNull()
    expect(wrapper.find(cardSelector).find('a').text()).toContain('Água')
  })

  it('shows the status badge before the actions only when asked to', () => {
    const records = [
      { id: '1', name: 'Água', active: true },
      { id: '2', name: 'Luz', active: false },
    ]
    const columns: ItemsTableColumn[] = [{ field: 'name', header: 'Nome', mobile: 'title' }]

    const plain = renderCards({ data: records, columns, feminineStatus: true })
    expect(plain.find(cardSelector).text()).not.toContain('Ativa')

    const withStatus = renderCards({
      data: records,
      columns,
      feminineStatus: true,
      compactStatus: true,
    })
    const cards = withStatus.findAll(cardSelector)
    expect(cards[0]!.text()).toContain('Ativa')
    expect(cards[1]!.text()).toContain('Inativa')

    const hidden = renderCards({
      data: records,
      columns,
      compactStatus: true,
      showStatus: false,
    })
    expect(hidden.find(cardSelector).text()).not.toContain('Ativ')
  })

  it('links the title to the detail and keeps the row click apart', async () => {
    const wrapper = renderCards({ detailRoute: 'items.detail' })

    const card = wrapper.findAll(cardSelector)[0]!
    expect(card.find('a').attributes('href')).toBe('/items/1')
    await card.find('a').trigger('click')
    expect(wrapper.emitted('rowSelected')).toBeUndefined()

    await card.trigger('click')
    expect(wrapper.emitted('rowSelected')).toEqual([[{ data: rows[0], index: 0 }]])
  })

  it('renders the cell slots of the title, the value and the lines, and the actions', async () => {
    const wrapper = renderCards(
      {},
      {
        'cell-name': ({ value }: { value: string }) => h('strong', value),
        'cell-amount': ({ value }: { value: string }) => h('b', value),
        'cell-dueDate': ({ value }: { value: string }) => h('i', value),
        actions: ({ item }: { item: { id: string } }) => h('button', { class: 'act' }, item.id),
      },
    )

    const card = wrapper.findAll(cardSelector)[0]!
    expect(card.find('strong').text()).toBe('Água')
    expect(card.find('b').text()).toBe('96,12')
    expect(card.find('i').text()).toBe('25/11')
    await card.find('button.act').trigger('click')
    expect(wrapper.emitted('rowSelected')).toBeUndefined()
  })

  it('falls back to the linked column as title and has no value or lines without them', () => {
    const wrapper = renderCards({
      columns: [
        { field: 'name', header: 'Nome', mobile: 'hide' },
        { field: 'bank', header: 'Banco', mobile: 'hide' },
      ],
    })

    const card = wrapper.findAll(cardSelector)[0]!
    expect(card.text()).toContain('Água')
    expect(card.text()).not.toContain('Vencimento')
    expect(card.text()).not.toContain('ACME')
  })

  it('marks the highlighted rows', () => {
    const wrapper = renderCards({ markedRow: (item: { id: string }) => item.id === '2' })

    const cards = wrapper.findAll(cardSelector)
    expect(cards[0]!.classes().join(' ')).not.toContain('inset')
    expect(cards[1]!.classes().join(' ')).toContain('inset')
  })

  it('tints the picked rows', () => {
    const wrapper = renderCards({ pickedRow: (item: { id: string }) => item.id === '1' })

    const cards = wrapper.findAll(cardSelector)
    expect(cards[0]!.attributes('data-picked')).toBe('true')
    expect(cards[0]!.classes()).toContain('bg-accent')
    expect(cards[1]!.attributes('data-picked')).toBeUndefined()
  })

  it('shows placeholders while loading', () => {
    const wrapper = renderCards({ data: [], totalElements: 0, loading: true })

    expect(wrapper.findAll('[aria-label="Carregando..."]')).toHaveLength(3)
  })

  it('shows no cards for an empty list', () => {
    const wrapper = renderCards({ data: [], totalElements: 0 })

    expect(wrapper.findAll(cardSelector)).toHaveLength(0)
  })
})

describe('ItemsTable header options', () => {
  it('hides the title of a column that is only for screen readers', () => {
    const wrapper = render({
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'reference', header: 'Abrir origem', srOnly: true },
      ],
    })

    expect(wrapper.find('th .sr-only').text()).toBe('Abrir origem')
  })

  it('sorts by the status column unless told otherwise', () => {
    expect(
      render()
        .findAll('th')
        .some((header) => header.find('button').exists() && header.text() === 'Situação'),
    ).toBe(true)

    const plain = render({ statusSortable: false })
    const status = plain.findAll('th').find((header) => header.text() === 'Situação')!
    expect(status.find('button').exists()).toBe(false)
  })

  it('tells the title slot of the compact card that it is compact', () => {
    useCompactViewport(true)
    const titles: boolean[] = []

    render(
      { columns: [{ field: 'name', header: 'Nome', mobile: 'title' }] },
      {
        'cell-name': ({ compact }: { compact?: boolean }) => {
          titles.push(compact === true)
          return h('span')
        },
      },
    )

    expect(titles).toEqual([true, true])
    useCompactViewport(false)
  })

  it('truncates only the columns that ask for it, keeping the link inside', () => {
    const wrapper = render({
      detailRoute: 'items.detail',
      columns: [
        { field: 'name', header: 'Nome', truncate: true, mobile: 'title' },
        { field: 'bank', header: 'Banco' },
      ],
    })

    const cells = wrapper.findAll('tbody tr')[0]!.findAll('td')
    const truncated = cells[1]!.get('[data-slot="truncated-text"]')
    expect(truncated.get('a').text()).toBe('Main')
    expect(truncated.classes()).toContain('md:min-w-36')
    expect(cells[2]!.find('[data-slot="truncated-text"]').exists()).toBe(false)
  })

  it('pins the actions to the right with the background of the row', () => {
    const wrapper = render(
      { pickedRow: (item: { id: string }) => item.id === '2' },
      { actions: () => h('button', 'Editar') },
    )

    const header = wrapper.findAll('thead th').slice(-1)[0]!
    const [plain, picked] = wrapper
      .findAll('tbody tr')
      .map((row) => row.findAll('td').slice(-1)[0]!)
    for (const cell of [header, plain!, picked!]) {
      expect(cell.classes()).toEqual(expect.arrayContaining(['sticky', 'right-0']))
    }
    expect(plain!.classes()).toContain('bg-card')
    expect(picked!.classes()).toContain('bg-accent')
    expect(picked!.classes()).not.toContain('bg-card')
  })

  it('pins a column that asks for it, as it does with the actions', () => {
    const wrapper = render({
      columns: [
        { field: 'name', header: 'Nome' },
        { field: 'bank', header: 'Banco', pinned: true },
      ],
      pickedRow: (item: { id: string }) => item.id === '2',
      showStatus: false,
    })

    const header = wrapper.findAll('thead th').slice(-1)[0]!
    const [plain, picked] = wrapper
      .findAll('tbody tr')
      .map((row) => row.findAll('td').slice(-1)[0]!)
    for (const cell of [header, plain!, picked!]) {
      expect(cell.classes()).toEqual(expect.arrayContaining(['sticky', 'right-0']))
    }
    expect(plain!.classes()).toContain('bg-card')
    expect(picked!.classes()).toContain('bg-accent')
    expect(wrapper.findAll('thead th')[0]!.classes()).not.toContain('sticky')
  })

  it('leaves the actions column out when asked to', async () => {
    const wrapper = render({ hideActions: true }, { actions: () => h('button', 'Editar') })

    expect(wrapper.findAll('thead th')).toHaveLength(3)
    expect(wrapper.findAll('tbody tr')[0]!.findAll('td')).toHaveLength(3)

    await wrapper.setProps({ hideActions: false })

    expect(wrapper.findAll('thead th')).toHaveLength(4)
    expect(wrapper.findAll('tbody tr')[0]!.findAll('td')).toHaveLength(4)
  })
})

describe('ItemsTable footer while loading', () => {
  afterEach(() => {
    useCompactViewport(false)
  })

  it.each([
    ['a wide screen', false],
    ['a phone', true],
  ])('shows no footer while the first rows load, on %s', (_, compact) => {
    useCompactViewport(compact)

    const wrapper = render({ data: [], totalElements: 0, loading: true })

    expect(wrapper.text()).not.toContain('0–0')
  })

  it('keeps the footer while the rows on screen reload', () => {
    const wrapper = render({ loading: true })

    expect(wrapper.text()).toContain('1–2 de 2')
  })
})
