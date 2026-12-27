import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TruncatedText from '@/components/listing/TruncatedText.vue'

function render(props: Record<string, unknown> = {}) {
  return mount(TruncatedText, {
    props,
    slots: { default: '<span>  Aluguel   do\n apartamento </span>' },
  })
}

describe('TruncatedText', () => {
  it('offers the whole text as a title once the pointer is over it', async () => {
    const wrapper = render()
    const text = wrapper.get('[data-slot="truncated-text"] > span')

    expect(text.attributes('title')).toBeUndefined()
    await text.trigger('mouseenter')

    expect(text.attributes('title')).toBe('Aluguel do apartamento')
  })

  it('leaves more room for the name of the record', () => {
    expect(render().get('[data-slot="truncated-text"]').classes()).toContain('md:min-w-24')
    expect(render({ primary: true }).get('[data-slot="truncated-text"]').classes()).toContain(
      'md:min-w-36',
    )
  })

  it('renders only the content when disabled', () => {
    const wrapper = render({ disabled: true })

    expect(wrapper.find('[data-slot="truncated-text"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('apartamento')
  })
})
