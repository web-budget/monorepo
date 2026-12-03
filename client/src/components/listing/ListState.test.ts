import { mount } from '@vue/test-utils'
import { Wallet } from 'lucide-vue-next'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import ListState, { type ListStateKind } from '@/components/listing/ListState.vue'
import i18n from '@/locales'

function render(props: {
  kind: ListStateKind
  query?: string
  message?: string
  creatable?: boolean
  clearable?: boolean
  outlineAction?: boolean
  copy?: { emptyAction?: string }
}) {
  return mount(ListState, {
    props: { entity: 'wallet', icon: Wallet, ...props },
    global: { plugins: [i18n] },
  })
}

describe('ListState', () => {
  it('invites the user to create the first record when the list is empty', async () => {
    const wrapper = render({ kind: 'empty' })

    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.text()).toContain('Nenhuma carteira cadastrada')
    expect(wrapper.text()).toContain('Cadastre a primeira carteira.')

    await wrapper.find('button').trigger('click')

    expect(wrapper.text()).toContain('Criar')
    expect(wrapper.emitted('create')).toHaveLength(1)
    expect(wrapper.emitted('clear')).toBeUndefined()
    expect(wrapper.emitted('retry')).toBeUndefined()
  })

  it('puts the icon of the action in the button of an empty list, and only there', () => {
    const icon = { render: () => h('svg', { 'data-slot': 'action-icon' }) }
    const empty = mount(ListState, {
      props: {
        entity: 'wallet',
        icon: Wallet,
        kind: 'empty',
        outlineAction: true,
        actionIcon: icon,
      },
      global: { plugins: [i18n] },
    })
    const error = mount(ListState, {
      props: { entity: 'wallet', icon: Wallet, kind: 'error', actionIcon: icon },
      global: { plugins: [i18n] },
    })

    expect(empty.find('button [data-slot="action-icon"]').exists()).toBe(true)
    expect(error.find('button [data-slot="action-icon"]').exists()).toBe(false)
    expect(render({ kind: 'empty' }).find('[data-slot="action-icon"]').exists()).toBe(false)
  })

  it('hides the create action of an empty list that cannot create', () => {
    const wrapper = render({ kind: 'empty', creatable: false })

    expect(wrapper.text()).toContain('Nenhuma carteira cadastrada')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('hides the clear action of a no-result list that cannot be cleared', () => {
    const wrapper = render({ kind: 'no-result', clearable: false })

    expect(wrapper.text()).toContain('Nada encontrado')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('puts the icon of a no-result list in a muted square', () => {
    const square = render({ kind: 'no-result' }).find('span')

    expect(square.classes()).toContain('bg-muted')
    expect(square.find('svg').exists()).toBe(true)
  })

  it('keeps the clear action of a no-result list by default', () => {
    expect(render({ kind: 'no-result' }).find('button').exists()).toBe(true)
  })

  it('drops the description of an empty list when the copy gives an empty one', () => {
    const wrapper = mount(ListState, {
      props: { entity: 'wallet', icon: Wallet, kind: 'empty', copy: { emptyDescription: '' } },
      global: { plugins: [i18n] },
    })

    expect(wrapper.findAll('p')).toHaveLength(1)
  })

  it('keeps the retry action of an error list that cannot create', () => {
    const wrapper = render({ kind: 'error', creatable: false })

    expect(wrapper.find('button').exists()).toBe(true)
  })

  it('names the search that found nothing and offers to clear it', async () => {
    const wrapper = render({ kind: 'no-result', query: 'poupanca' })

    expect(wrapper.text()).toContain('Nada encontrado para “poupanca”')
    expect(wrapper.text()).toContain('Confira a grafia')

    await wrapper.find('button').trigger('click')

    expect(wrapper.find('button').text()).toBe('Limpar busca')
    expect(wrapper.emitted('clear')).toHaveLength(1)
  })

  it('offers to show everything when only the status filter found nothing', () => {
    const wrapper = render({ kind: 'no-result' })

    expect(wrapper.text()).toContain('Nada encontrado neste filtro')
    expect(wrapper.find('button').text()).toBe('Mostrar todos')
  })

  it('explains the failure with the server message and offers to try again', async () => {
    const wrapper = render({ kind: 'error', message: 'O servidor não respondeu.' })

    expect(wrapper.attributes('role')).toBe('alert')
    expect(wrapper.text()).toContain('Não foi possível carregar as carteiras')
    expect(wrapper.text()).toContain('O servidor não respondeu.')

    await wrapper.find('button').trigger('click')

    expect(wrapper.find('button').text()).toBe('Tentar de novo')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('falls back to a generic message when the server said nothing', () => {
    const wrapper = render({ kind: 'error' })

    expect(wrapper.text()).toContain('Confira sua conexão e tente de novo.')
  })
  it('can name the action of an empty list and show it as a small outline button without the plus', () => {
    const wrapper = render({ kind: 'empty', outlineAction: true, copy: { emptyAction: 'Novo' } })

    const button = wrapper.find('button')
    expect(button.text()).toBe('Novo')
    expect(button.attributes('data-variant')).toBe('outline')
    expect(button.attributes('data-size')).toBe('sm')
    expect(button.find('svg').exists()).toBe(false)
  })
})
