import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MovementPickBox from '@/components/movements/MovementPickBox.vue'
import { createTestPlugins } from '@/test/mounting'

function render(movement: Record<string, unknown> = {}, picked = false) {
  const { plugins } = createTestPlugins()
  return mount(MovementPickBox, {
    props: { movement: { name: 'Conta de água', status: 'OPEN', ...movement }, picked },
    global: { plugins },
  })
}

describe('MovementPickBox', () => {
  it('labels the box with the movement and emits when it is toggled', async () => {
    const wrapper = render()
    const box = wrapper.find('[role="checkbox"]')

    expect(box.attributes('aria-label')).toBe('Selecionar Conta de água')
    expect(wrapper.find('[data-slot="pick-box"]').attributes('title')).toBeUndefined()

    await box.trigger('click')

    expect(wrapper.emitted('toggle')).toHaveLength(1)
  })

  it('shows the box checked when picked', () => {
    expect(render({}, true).find('[role="checkbox"]').attributes('data-state')).toBe('checked')
  })

  it('disables the box of a paid movement and says why on the wrapper', () => {
    const wrapper = render({ status: 'PAID' })

    expect(wrapper.find('[role="checkbox"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-slot="pick-box"]').attributes('title')).toBe('Já pago')
  })

  it('disables the box of an invoice payment and says why', () => {
    const wrapper = render({ invoicePayment: true })

    expect(wrapper.find('[role="checkbox"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-slot="pick-box"]').attributes('title')).toBe(
      'Pagamento de fatura se paga pela fatura',
    )
  })

  it('does not let the click reach the row', async () => {
    const outer: string[] = []
    const wrapper = render()
    wrapper.element.parentElement?.addEventListener('click', () => outer.push('row'))

    await wrapper.find('[data-slot="pick-box"]').trigger('click')

    expect(outer).toEqual([])
  })

  it('cancels the default action so a link around the box never navigates', async () => {
    const wrapper = render()
    let seen: Event | undefined
    wrapper.element.parentElement!.addEventListener(
      'click',
      (event: Event) => {
        seen = event
      },
      true,
    )

    await wrapper.find('[role="checkbox"]').trigger('click')

    expect(seen!.defaultPrevented).toBe(true)
  })
})
