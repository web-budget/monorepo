import { describe, expect, it } from 'vitest'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import { createTestPlugins, mountInSidebar } from '@/test/mounting'

function render(demoModeEnabled: boolean) {
  const { plugins } = createTestPlugins({
    initialState: { auth: { session: { name: 'Maria', demoModeEnabled } } },
  })
  return mountInSidebar(AppSidebar, {}, plugins)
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
})
