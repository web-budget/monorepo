import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SearchField from '@/components/listing/SearchField.vue'
import i18n from '@/locales'

function render(filter = '') {
  return mount(SearchField, {
    props: { filter, placeholder: 'Nome da compra' },
    global: { plugins: [i18n] },
  })
}

describe('SearchField', () => {
  it('follows the typed text but searches only on Enter or on the magnifier', async () => {
    const wrapper = render()

    await wrapper.find('input').setValue('posto')
    expect(wrapper.emitted('update:filter')).toEqual([['posto']])
    expect(wrapper.emitted('onFilterChange')).toBeUndefined()

    await wrapper.find('input').trigger('keydown.enter')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('onFilterChange')).toHaveLength(2)
  })

  it('shows the clear button only with text and clears just the text', async () => {
    const wrapper = render('posto')

    expect(wrapper.find('input').attributes('placeholder')).toBe('Nome da compra')
    await wrapper.find('button[aria-label="Limpar filtro"]').trigger('click')

    expect(wrapper.emitted('update:filter')).toEqual([['']])
    expect(wrapper.emitted('onFilterReset')).toHaveLength(1)
    expect(wrapper.find('button[aria-label="Limpar filtro"]').exists()).toBe(false)
  })

  it('shows the text the parent sets', async () => {
    const wrapper = render()

    await wrapper.setProps({ filter: 'mercado' })

    expect(wrapper.find('input').element.value).toBe('mercado')
  })
})
