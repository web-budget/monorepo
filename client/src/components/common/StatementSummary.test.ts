import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import StatementGroup from '@/components/common/StatementGroup.vue'
import StatementRow from '@/components/common/StatementRow.vue'
import StatementSummary from '@/components/common/StatementSummary.vue'

describe('StatementSummary', () => {
  it('draws the box with the muted background and the border', () => {
    const wrapper = mount(StatementSummary, { slots: { default: () => h('p', 'linhas') } })

    expect(wrapper.attributes('data-slot')).toBe('statement-summary')
    expect(wrapper.classes()).toEqual(
      expect.arrayContaining(['bg-muted/50', 'border', 'rounded-md', 'p-3', 'text-sm']),
    )
    expect(wrapper.text()).toBe('linhas')
  })

  it('lets the dialog name the block', () => {
    const wrapper = mount(StatementSummary, { attrs: { 'data-slot': 'payment-summary' } })

    expect(wrapper.attributes('data-slot')).toBe('payment-summary')
  })
})

describe('StatementRow', () => {
  it('says the label in muted text and the value on the right', () => {
    const wrapper = mount(StatementRow, {
      props: { label: 'Valor do movimento' },
      slots: { default: () => 'R$ 1.250,00' },
    })

    expect(wrapper.find('dt').text()).toBe('Valor do movimento')
    expect(wrapper.find('dt').classes()).toContain('text-muted-foreground')
    expect(wrapper.find('dd').text()).toBe('R$ 1.250,00')
    expect(wrapper.find('dl').classes()).not.toContain('border-t')
    expect(wrapper.find('dl').classes()).not.toContain('font-semibold')
    expect(wrapper.find('p').exists()).toBe(false)
  })

  it('draws the total with a line above and bold', () => {
    const wrapper = mount(StatementRow, { props: { label: 'Valor pago', variant: 'total' } })

    expect(wrapper.find('dl').classes()).toEqual(
      expect.arrayContaining(['border-t', 'font-semibold']),
    )
    expect(wrapper.find('dt').classes()).not.toContain('text-muted-foreground')
  })

  it('draws the emphasis in bold without the line', () => {
    const wrapper = mount(StatementRow, { props: { label: 'Saldo depois', variant: 'emphasis' } })

    expect(wrapper.find('dl').classes()).toContain('font-semibold')
    expect(wrapper.find('dl').classes()).not.toContain('border-t')
  })

  it('writes the caption under the row', () => {
    const wrapper = mount(StatementRow, {
      props: { label: 'Resultado', variant: 'total', caption: 'Receitas − despesas' },
    })

    expect(wrapper.find('p').text()).toBe('Receitas − despesas')
    expect(wrapper.find('p').classes()).toContain('text-xs')
  })
})

describe('StatementGroup', () => {
  it('names the side and separates the sides that follow the first', () => {
    const wrapper = mount({
      render: () =>
        h('div', [
          h(StatementGroup, { title: 'Poupança' }, () => h(StatementRow, { label: 'Antes' })),
          h(StatementGroup, { title: 'Conta corrente' }),
        ]),
    })

    const groups = wrapper.findAll('[data-slot="statement-group"]')
    expect(groups.map((group) => group.find('p').text())).toEqual(['Poupança', 'Conta corrente'])
    expect(groups[0]!.classes()).toContain('not-first-of-type:border-dashed')
    expect(groups[0]!.text()).toContain('Antes')
  })
})
