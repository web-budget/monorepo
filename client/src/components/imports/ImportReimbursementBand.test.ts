import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import ImportReimbursementBand from '@/components/imports/ImportReimbursementBand.vue'
import { createTestPlugins } from '@/test/mounting'
import type { ImportReimbursement } from '@/types'

const reimbursement: ImportReimbursement = {
  name: 'Reembolso da fatura Visa, novembro',
  value: 1386.4,
  costCenter: { id: 'cc-1', name: 'Casa', fullName: 'Casa' },
  classification: { id: 'cl-1', name: 'Reembolsos', type: 'INCOME' },
  movement: { id: 'm-1', status: 'OPEN' },
  state: 'OPEN',
}

function render(props: Record<string, unknown> = {}) {
  const { plugins } = createTestPlugins({
    routes: [
      {
        path: '/financial/movements/:id/detail',
        name: 'movements.detail',
        component: { render: () => h('div') },
      },
    ],
  })
  return mount(ImportReimbursementBand, {
    props: { reimbursement: null, ...props },
    attachTo: document.body,
    global: { plugins },
  })
}

function slot(wrapper: ReturnType<typeof render>, name: string) {
  return wrapper.find(`[data-slot="${name}"]`)
}

describe('ImportReimbursementBand', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('shows only the title and the button to inform when the draft has no reimbursement', async () => {
    const wrapper = render({ editable: true })

    expect(wrapper.text()).toContain('Reembolso')
    expect(slot(wrapper, 'reimbursement-name').exists()).toBe(false)

    await slot(wrapper, 'reimbursement-inform').trigger('click')

    expect(wrapper.emitted('inform')).toHaveLength(1)
  })

  it('shows the name, where it goes and the value, with the buttons to edit and remove', async () => {
    const wrapper = render({ editable: true, reimbursement })

    expect(slot(wrapper, 'reimbursement-name').text()).toBe('Reembolso da fatura Visa, novembro')
    expect(slot(wrapper, 'reimbursement-destination').text()).toBe('Casa › Reembolsos')
    expect(slot(wrapper, 'reimbursement-value').text().replace(/\s/g, ' ')).toBe('R$ 1.386,40')
    expect(slot(wrapper, 'reimbursement-inform').exists()).toBe(false)
    expect(slot(wrapper, 'reimbursement-state').exists()).toBe(false)

    await slot(wrapper, 'reimbursement-edit').trigger('click')
    await slot(wrapper, 'reimbursement-remove').trigger('click')

    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('hides the saved reimbursement behind the skeleton while loading', () => {
    const wrapper = render({ editable: true, reimbursement, loading: true })

    expect(slot(wrapper, 'reimbursement-name').exists()).toBe(false)
    expect(slot(wrapper, 'reimbursement-loading').exists()).toBe(true)
  })

  it('disables the buttons while something is being saved', () => {
    const wrapper = render({ editable: true, reimbursement, busy: true })

    expect(slot(wrapper, 'reimbursement-edit').attributes('disabled')).toBeDefined()
    expect(slot(wrapper, 'reimbursement-remove').attributes('disabled')).toBeDefined()
  })

  it('shows the skeleton instead of the buttons while the draft loads', () => {
    const wrapper = render({ editable: true, loading: true })

    expect(slot(wrapper, 'reimbursement-loading').exists()).toBe(true)
    expect(slot(wrapper, 'reimbursement-inform').exists()).toBe(false)
  })

  it('marks the band when the save was refused because of it', () => {
    const marked = render({ editable: true, reimbursement, refused: true })
    const normal = render({ editable: true, reimbursement })

    expect(marked.find('[data-slot="reimbursement"]').classes()).toContain('border-destructive/50')
    expect(normal.find('[data-slot="reimbursement"]').classes()).not.toContain(
      'border-destructive/50',
    )
  })

  it.each([
    ['OPEN', 'Em aberto'],
    ['PAID', 'Recebido'],
  ] as const)(
    'reads the saved reimbursement as %s with a link to the movement and no buttons',
    async (state, label) => {
      const wrapper = render({ reimbursement: { ...reimbursement, state } })
      await flushPromises()

      expect(slot(wrapper, 'reimbursement-state').text()).toBe(label)
      expect(slot(wrapper, 'reimbursement-name').element.tagName).toBe('A')
      expect(slot(wrapper, 'reimbursement-name').attributes('href')).toBe(
        '/financial/movements/m-1/detail',
      )
      expect(slot(wrapper, 'reimbursement-edit').exists()).toBe(false)
      expect(slot(wrapper, 'reimbursement-remove').exists()).toBe(false)
      expect(slot(wrapper, 'reimbursement-inform').exists()).toBe(false)
    },
  )

  it('reads a reimbursement deleted on the movements as plain text', () => {
    const wrapper = render({
      reimbursement: { ...reimbursement, movement: null, state: 'DELETED' },
    })

    expect(slot(wrapper, 'reimbursement-state').text()).toBe('Excluído')
    expect(slot(wrapper, 'reimbursement-name').element.tagName).toBe('SPAN')
  })

  it('shows no badge when the server sends no state', () => {
    const wrapper = render({ reimbursement: { ...reimbursement, state: null } })

    expect(slot(wrapper, 'reimbursement-state').exists()).toBe(false)
  })

  it('shows nothing but the title when a read only band has no reimbursement', () => {
    const wrapper = render()

    expect(wrapper.text()).toBe('Reembolso')
  })
})
