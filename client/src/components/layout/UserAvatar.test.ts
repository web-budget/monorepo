import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import UserAvatar from '@/components/layout/UserAvatar.vue'

const PHOTO = '/private/v1/auth/avatar'

function render(props: { name?: string; photo?: string } = {}) {
  return mount(UserAvatar, { props: { name: 'Ana Souza', ...props } })
}

describe('UserAvatar', () => {
  it('shows only the initials without a photo', () => {
    const wrapper = render()

    expect(wrapper.text()).toBe('AS')
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('keeps the initials and puts the photo over them, hidden until it loads', () => {
    const wrapper = render({ photo: PHOTO })

    const image = wrapper.get('img')

    expect(wrapper.text()).toBe('AS')
    expect(image.attributes('src')).toBe(PHOTO)
    expect(image.attributes('alt')).toBe('')
    expect(image.classes()).toContain('opacity-0')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['relative', 'overflow-hidden']))
  })

  it('shows the photo after it loads', async () => {
    const wrapper = render({ photo: PHOTO })

    await wrapper.get('img').trigger('load')

    expect(wrapper.get('img').classes()).not.toContain('opacity-0')
  })

  it('drops the photo and keeps the initials when it fails to load', async () => {
    const wrapper = render({ photo: PHOTO })

    await wrapper.get('img').trigger('error')

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toBe('AS')
  })

  it('goes back to the first state when the photo changes', async () => {
    const wrapper = render({ photo: PHOTO })
    await wrapper.get('img').trigger('error')

    await wrapper.setProps({ photo: `${PHOTO}?other` })

    expect(wrapper.get('img').classes()).toContain('opacity-0')

    await wrapper.get('img').trigger('load')
    await wrapper.setProps({ photo: PHOTO })

    expect(wrapper.get('img').classes()).toContain('opacity-0')
  })

  it('removes the photo when the prop goes away', async () => {
    const wrapper = render({ photo: PHOTO })

    await wrapper.setProps({ photo: undefined })

    expect(wrapper.find('img').exists()).toBe(false)
  })
})
