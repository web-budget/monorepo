import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, onMounted } from 'vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import { useSidebar } from '@/components/ui/sidebar'
import { useCompactViewport } from '@/test/crud'
import { createTestPlugins, mountInSidebar } from '@/test/mounting'

const avatarImage = 'img[src="/private/v1/auth/avatar"]'

function render(demoModeEnabled: boolean) {
  const { plugins } = createTestPlugins({
    initialState: { auth: { session: { name: 'Maria', demoModeEnabled } } },
  })
  return mountInSidebar(AppSidebar, {}, plugins)
}

async function renderOnPhone(gravatarEnabled: boolean) {
  useCompactViewport(true)
  const OpenSidebar = defineComponent({
    setup() {
      const { setOpenMobile } = useSidebar()
      onMounted(() => setOpenMobile(true))
      return () => h(AppSidebar)
    },
  })
  const { plugins } = createTestPlugins({
    initialState: {
      auth: { session: { name: 'Maria', email: 'maria@example.com', gravatarEnabled } },
    },
  })
  const wrapper = mountInSidebar(OpenSidebar, {}, plugins)
  await flushPromises()
  return wrapper
}

describe('AppSidebar', () => {
  it('shows the version in the footer', () => {
    const text = render(false).text()

    expect(text).toContain('webBudget dev')
    expect(text).not.toContain('demo')
  })

  it('marks the version as the demonstration when the session is in demonstration mode', () => {
    expect(render(true).text()).toContain('webBudget dev · demo')
  })

  describe('on the phone', () => {
    it('puts the gravatar photo over the initials in the footer of the menu', async () => {
      const wrapper = await renderOnPhone(true)

      expect(document.body.textContent).toContain('maria@example.com')
      expect(document.body.querySelectorAll(avatarImage)).toHaveLength(1)

      wrapper.unmount()
      useCompactViewport(false)
    })

    it('shows only the initials when gravatar is disabled', async () => {
      const wrapper = await renderOnPhone(false)

      expect(document.body.textContent).toContain('maria@example.com')
      expect(document.body.querySelector('img')).toBeNull()

      wrapper.unmount()
      useCompactViewport(false)
    })
  })
})
