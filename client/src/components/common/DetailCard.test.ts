import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DetailCard from '@/components/common/DetailCard.vue'
import { createTestPlugins } from '@/test/mounting'

function render(props: { loaded: boolean; messages?: string[] }) {
  const { plugins, router } = createTestPlugins()
  const wrapper = mount(DetailCard, {
    props: { title: 'Main', back: '/wallets', messages: [], ...props },
    slots: { default: '<p data-slot="content">content</p>', footer: '<p>footer</p>' },
    global: { plugins },
  })
  return { wrapper, router }
}

describe('DetailCard', () => {
  it('shows the title, the actions and the content of a loaded record', () => {
    const { wrapper } = render({ loaded: true })

    expect(wrapper.find('h1').text()).toBe('Main')
    expect(wrapper.text()).toContain('Excluir')
    expect(wrapper.text()).toContain('Editar')
    expect(wrapper.find('[data-slot="content"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="detail-footer"]').exists()).toBe(true)
    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(false)
  })

  it('keeps the record on screen when an action on it fails', () => {
    const { wrapper } = render({ loaded: true, messages: ['Falhou'] })

    expect(wrapper.find('[data-slot="server-error"]').text()).toBe('Falhou')
    expect(wrapper.find('[data-slot="content"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Voltar')
  })

  it('shows only a skeleton while the record loads', () => {
    const { wrapper } = render({ loaded: false })

    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(true)
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('[data-slot="content"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="detail-footer"]').exists()).toBe(false)
  })

  it('shows only the error and the way back when the record cannot be loaded', async () => {
    const { wrapper, router } = render({ loaded: false, messages: ['Não existe', 'Não existe'] })

    expect(wrapper.findAll('[data-slot="server-error"] li').map((item) => item.text())).toEqual([
      'Não existe',
    ])
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('[data-slot="content"]').exists()).toBe(false)
    expect(wrapper.find('[data-slot="detail-skeleton"]').exists()).toBe(false)

    const back = wrapper.get('a')
    expect(back.text()).toBe('Voltar')
    await back.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/wallets')
  })
})
