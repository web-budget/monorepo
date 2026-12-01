import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ComboboxPicker from '@/components/forms/ComboboxPicker.vue'
import { comboboxTrigger } from '@/test/combobox'

const longLabel = 'Estilo de vida > Lazer e viagens internacionais de fim de ano e feriados'

function render() {
  return mount(ComboboxPicker, {
    props: {
      options: [{ label: longLabel, value: 'long' }],
      modelValue: 'long',
      searchPlaceholder: 'Buscar',
      emptyMessage: 'Nada',
      loadingMessage: 'Carregando',
    },
    attachTo: document.body,
  })
}

describe('ComboboxPicker', () => {
  it('lets its root shrink to the column instead of growing to a long label', () => {
    const root = render().find('[data-slot="combobox"]')

    expect(root.classes()).toEqual(expect.arrayContaining(['w-full', 'min-w-0']))
  })

  it('truncates a long selected label inside the trigger', () => {
    const trigger = comboboxTrigger(render())
    const text = trigger.find('span')

    expect(trigger.classes()).toContain('min-w-0')
    expect(text.classes()).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', 'truncate']))
    expect(text.text()).toBe(longLabel)
  })
})
