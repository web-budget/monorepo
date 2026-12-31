import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ItemsTableFooter from '@/components/listing/ItemsTableFooter.vue'
import UpcomingCard from '@/components/dashboards/UpcomingCard.vue'
import { useCompactViewport } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'
import type { PeriodUpcoming, PeriodUpcomingItem } from '@/types'

function item(overrides: Partial<PeriodUpcomingItem>): PeriodUpcomingItem {
  return {
    id: 'm-1',
    name: 'Aluguel',
    type: 'EXPENSE',
    value: 1500,
    estimated: false,
    dueDate: '2026-12-05',
    financialPeriod: { id: 'p-1', name: 'Dezembro de 2026' },
    invoicePayment: false,
    overdue: false,
    ...overrides,
  }
}

const upcoming: PeriodUpcoming = {
  toReceive: 300,
  toPay: 1690,
  items: [
    item({ id: 'late', name: 'Conta de luz', value: 190, dueDate: '2026-11-24', overdue: true }),
    item({ id: 'salary', name: 'Freela', type: 'INCOME', value: 300, dueDate: '2026-11-30' }),
    item({ id: 'invoice', name: 'Fatura Visa', invoicePayment: true }),
  ],
}

function render(data: PeriodUpcoming = upcoming) {
  return mount(UpcomingCard, {
    props: { upcoming: data },
    global: { plugins: createTestPlugins().plugins },
  })
}

describe('UpcomingCard', () => {
  beforeEach(() => {
    useCompactViewport(false)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 27))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('totals what comes in and goes out', () => {
    const wrapper = render()

    expect(wrapper.find('h2').text()).toBe('Próximos 30 dias')
    expect(wrapper.find('[data-slot="to-receive"]').text()).toMatch(/^R\$\s*300,00$/)
    expect(wrapper.find('[data-slot="to-pay"]').text()).toMatch(/^R\$\s*1\.690,00$/)
  })

  it('lists the overdue first with the highlight and how many days late', () => {
    const rows = render().findAll('tbody tr')

    expect(rows).toHaveLength(3)
    expect(rows[0]!.attributes('data-state')).toBe('selected')
    expect(rows[0]!.text()).toContain('24/11')
    expect(rows[0]!.find('[data-slot="overdue"]').text()).toBe('Vencido há 3 dias')
    expect(rows[1]!.text()).toContain('Em aberto')
    expect(rows[1]!.attributes('data-state')).toBeUndefined()
    expect(rows[2]!.text()).toContain('fatura')
    expect(rows[2]!.text()).toContain('Dezembro de 2026')
  })

  it('writes one day in the singular', () => {
    const wrapper = render({
      ...upcoming,
      items: [item({ dueDate: '2026-11-26', overdue: true })],
    })

    expect(wrapper.find('[data-slot="overdue"]').text()).toBe('Vencido há 1 dia')
  })

  it('opens the movement by click and by Enter', async () => {
    const wrapper = render()
    const rows = wrapper.findAll('tbody tr')

    await rows[0]!.trigger('click')
    await rows[1]!.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('open')!.map(([opened]) => (opened as PeriodUpcomingItem).id)).toEqual([
      'late',
      'salary',
    ])
  })

  it('says nothing is due when the list is empty', () => {
    const wrapper = render({ toReceive: 0, toPay: 0, items: [] })

    expect(wrapper.find('[data-state="empty"]').text()).toBe('Nada vence nos próximos 30 dias')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('turns each movement into a card on the phone', async () => {
    useCompactViewport(true)
    const wrapper = render()

    const cards = wrapper.findAll('[data-layout="compact"] > div.cursor-pointer')
    expect(cards).toHaveLength(3)
    expect(cards[0]!.classes()).toContain('shadow-[inset_3px_0_0_var(--highlight)]')
    expect(cards[0]!.find('[data-slot="overdue"]').text()).toBe('Vencido há 3 dias')
    expect(cards[1]!.text()).toContain('Vencimento: 30/11')
    expect(cards[1]!.text()).toContain('Em aberto')
    expect(cards[2]!.text()).toContain('fatura')
    expect(cards[1]!.classes()).not.toContain('shadow-[inset_3px_0_0_var(--highlight)]')

    await cards[0]!.trigger('click')
    await cards[1]!.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('open')).toHaveLength(2)
  })

  describe('with many movements', () => {
    const many = (count: number): PeriodUpcoming => ({
      toReceive: 0,
      toPay: 0,
      items: Array.from({ length: count }, (_, index) =>
        item({ id: `m-${index}`, name: `Movimento ${index}` }),
      ),
    })

    it('shows 25 per page with the footer outside the card', async () => {
      const wrapper = render(many(30))

      expect(wrapper.findAll('tbody tr')).toHaveLength(25)
      const footer = wrapper.getComponent(ItemsTableFooter)
      expect(footer.text()).toContain('1–25 de 30 movimentos')
      expect(wrapper.find('[data-slot="card"]').element.contains(footer.element)).toBe(false)

      footer.vm.$emit('pageChanged', { currentPage: 1, pageSize: 25 })
      await nextTick()
      expect(wrapper.findAll('tbody tr')).toHaveLength(5)
      expect(wrapper.findAll('tbody tr')[0]!.text()).toContain('Movimento 25')
    })

    it('goes back to the first page when the movements change', async () => {
      const wrapper = render(many(30))
      wrapper
        .getComponent(ItemsTableFooter)
        .vm.$emit('pageChanged', { currentPage: 1, pageSize: 25 })
      await nextTick()

      await wrapper.setProps({ upcoming: many(28) })

      expect(wrapper.findAll('tbody tr')[0]!.text()).toContain('Movimento 0')
    })
  })

  it('badges only the estimated movement', () => {
    const wrapper = render({
      items: [
        item({ id: 'energy', name: 'Energia', estimated: true }),
        item({ id: 'rent', name: 'Aluguel' }),
      ],
    } as never)

    const badged = (name: string) =>
      wrapper
        .findAll('tbody tr')
        .find((row) => row.text().includes(name))!
        .find('[data-slot="estimated"]')
        .exists()
    expect(badged('Energia')).toBe(true)
    expect(badged('Aluguel')).toBe(false)
  })

  it('does not give the name an unconditional minimum width of its own', () => {
    const wrapper = render()

    const name = wrapper.get('tbody [data-slot="truncated-text"]')
    expect(name.classes()).toContain('md:min-w-0')
    expect(name.classes()).not.toContain('md:min-w-36')
  })
})
