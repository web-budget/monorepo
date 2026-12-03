import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PasswordTab from '@/components/account/PasswordTab.vue'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { createTestPlugins } from '@/test/mounting'

function render(email: string, demoModeEnabled: boolean) {
  installZodErrorMap()
  const { plugins } = createTestPlugins({
    initialState: {
      auth: { session: { name: 'Maria', email, hasPassword: true, demoModeEnabled } },
    },
  })
  return mount(PasswordTab, { attachTo: document.body, global: { plugins } })
}

describe('PasswordTab in demonstration mode', () => {
  it('locks the fields and the save button of the protected account', () => {
    const wrapper = render('admin@webbudget.com.br', true)

    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  })

  it('keeps the other accounts able to change the password', () => {
    const wrapper = render('carla@example.com', true)

    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('treats the administrator account as any other outside the demonstration', () => {
    const wrapper = render('admin@webbudget.com.br', false)

    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined()
  })
})
