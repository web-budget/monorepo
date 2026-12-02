import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SelectionBar from '@/components/listing/SelectionBar.vue'
import { createTestPlugins } from '@/test/mounting'

function render(props: Record<string, unknown> = {}) {
  const { plugins } = createTestPlugins()
  return mount(SelectionBar, {
    props: { expenses: 3, incomes: 0, total: 393.8, ...props },
    global: { plugins },
  })
}

function payButton(wrapper: ReturnType<typeof render>) {
  return wrapper.find('[data-slot="pay-wrapper"] button')
}

describe('SelectionBar', () => {
  it('counts the selection with its total and offers to pay the selected', () => {
    const wrapper = render()

    expect(wrapper.text()).toContain('3 selecionados')
    expect(wrapper.text()).toContain('393,80')
    expect(payButton(wrapper).text()).toBe('Pagar selecionados')
    expect(payButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('uses the singular for one movement', () => {
    expect(render({ expenses: 1, total: 10 }).text()).toContain('1 selecionado')
  })

  it('tones the total by the direction of the selection', () => {
    expect(render().find('.text-expense').exists()).toBe(true)
    expect(render({ expenses: 0, incomes: 2, total: 1080 }).find('.text-income').exists()).toBe(
      true,
    )
  })

  it('offers to receive the selected when only incomes are selected', () => {
    const wrapper = render({ expenses: 0, incomes: 2, total: 1080 })

    expect(wrapper.text()).toContain('2 selecionados')
    expect(payButton(wrapper).text()).toBe('Receber selecionados')
  })

  it('splits the count, hides the total and blocks the button when expenses and incomes are mixed', () => {
    const wrapper = render({ expenses: 2, incomes: 1 })

    expect(wrapper.text()).toContain('2 despesas · 1 receita')
    expect(wrapper.text()).not.toContain('R$')
    expect(payButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-slot="pay-wrapper"]').attributes('title')).toBe(
      'Selecione só despesas ou só receitas',
    )
  })

  it('has no hint when the selection can be paid', () => {
    expect(render().find('[data-slot="pay-wrapper"]').attributes('title')).toBeUndefined()
  })

  it('blocks the button while loading', () => {
    expect(payButton(render({ loading: true })).attributes('disabled')).toBeDefined()
  })

  it('keeps the focus on the field when the mouse goes down on Limpar seleção', () => {
    const wrapper = render()
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    wrapper.findAll('button')[0]!.element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('emits pay and clear', async () => {
    const wrapper = render()

    await payButton(wrapper).trigger('click')
    await wrapper.findAll('button')[0]!.trigger('click')

    expect(wrapper.emitted('pay')).toHaveLength(1)
    expect(wrapper.emitted('clear')).toHaveLength(1)
  })
})
