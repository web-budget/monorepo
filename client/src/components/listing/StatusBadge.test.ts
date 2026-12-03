import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import i18n from '@/locales'

function render(props: {
  active?: boolean
  feminine?: boolean
  activeLabel?: string
  inactiveLabel?: string
}) {
  return mount(StatusBadge, { props, global: { plugins: [i18n] } })
}

describe('StatusBadge', () => {
  it('shows the active label', () => {
    expect(render({ active: true }).text()).toBe('Ativo')
  })

  it('shows the inactive label', () => {
    expect(render({ active: false }).text()).toBe('Inativo')
  })

  it('is inactive by default', () => {
    expect(render({}).text()).toBe('Inativo')
  })

  it('shows the feminine labels for a feminine entity', () => {
    expect(render({ active: true, feminine: true }).text()).toBe('Ativa')
    expect(render({ active: false, feminine: true }).text()).toBe('Inativa')
  })

  it('uses the labels it is given for each state', () => {
    const labels = {
      activeLabel: 'recurrent-movement.status.active',
      inactiveLabel: 'recurrent-movement.status.ended',
    }

    expect(render({ active: true, ...labels }).text()).toBe('Ativo')
    expect(render({ active: false, ...labels }).text()).toBe('Encerrado')
  })

  it('falls back to the standard label for the state it was not given one', () => {
    const labels = { activeLabel: 'recurrent-movement.status.active' }

    expect(render({ active: false, ...labels }).text()).toBe('Inativo')
  })

  it('shows an active record with the approved dot and an inactive one as neutral', () => {
    const active = render({ active: true })
    const inactive = render({ active: false })

    expect(active.classes()).toContain('bg-income-muted')
    expect(active.classes()).toContain('text-income')
    expect(active.classes()).toContain('before:size-1.5')
    expect(active.classes()).not.toContain('bg-secondary')
    expect(inactive.classes()).toContain('bg-secondary')
    expect(inactive.classes()).not.toContain('bg-income-muted')
    expect(inactive.classes()).not.toContain('before:size-1.5')
    expect(inactive.classes()).not.toContain('opacity-70')
  })
})
