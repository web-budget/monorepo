import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import i18n from '@/locales'

interface Props {
  value: number | null
  zeroIfNull?: boolean
  signed?: boolean
  bare?: boolean
  glued?: boolean
  tone?: 'income' | 'expense'
}

function render(props: Props) {
  return mount(CurrencyDisplay, { props, global: { plugins: [i18n] } })
}

describe('CurrencyDisplay', () => {
  it('formats the value as Brazilian currency', () => {
    expect(render({ value: 1234.5 }).text()).toMatch(/^R\$\s*1\.234,50$/)
  })

  it('never breaks the value across lines', () => {
    expect(render({ value: 98765432.1 }).classes()).toContain('whitespace-nowrap')
  })

  it('uses tabular monospaced digits', () => {
    expect(render({ value: 50 }).classes()).toEqual(
      expect.arrayContaining(['font-mono', 'tabular-nums']),
    )
  })

  it('renders nothing for a null value', () => {
    expect(render({ value: null }).text()).toBe('')
  })

  it('renders an unsigned zero for a null value when asked to', () => {
    expect(render({ value: null, zeroIfNull: true }).text()).toMatch(/^R\$\s*0,00$/)
  })
})

describe('CurrencyDisplay sign', () => {
  it.each([
    ['a positive value', 2300, /^R\$\s*2\.300,00$/],
    ['zero', 0, /^R\$\s*0,00$/],
  ])('leaves %s without a sign or a color', (_, value, text) => {
    const wrapper = render({ value })

    expect(wrapper.text()).toMatch(text)
    expect(wrapper.classes()).not.toContain('text-income')
    expect(wrapper.classes()).not.toContain('text-expense')
    expect(wrapper.attributes('data-direction')).toBeUndefined()
  })

  it('writes a negative value with a minus sign and the expense color', () => {
    const wrapper = render({ value: -2300 })

    expect(wrapper.text()).toMatch(/^−R\$\s*2\.300,00$/)
    expect(wrapper.classes()).toContain('text-expense')
    expect(wrapper.attributes('data-direction')).toBe('expense')
  })

  it.each(['income', 'expense'] as const)('colors a positive value with the %s tone', (tone) => {
    const wrapper = render({ value: 1234, tone })

    expect(wrapper.text()).toMatch(/^R\$\s*1\.234,00$/)
    expect(wrapper.classes()).toContain(`text-${tone}`)
    expect(wrapper.attributes('data-direction')).toBe(tone)
  })

  it('lets the sign and the color of a negative value win over the tone', () => {
    const wrapper = render({ value: -50, tone: 'income' })

    expect(wrapper.text()).toMatch(/^−R\$\s*50,00$/)
    expect(wrapper.classes()).toContain('text-expense')
    expect(wrapper.classes()).not.toContain('text-income')
  })

  it('keeps the expense color of a negative value over a color given by the screen', () => {
    const wrapper = mount(CurrencyDisplay, {
      props: { value: -50 },
      attrs: { class: 'text-muted-foreground' },
      global: { plugins: [i18n] },
    })

    expect(wrapper.classes()).toContain('text-expense!')
  })

  it('treats what is left of a sum that cancels out as zero', () => {
    const wrapper = render({ value: 0.3 - 0.1 - 0.2 })

    expect(wrapper.text()).toMatch(/^R\$\s*0,00$/)
    expect(wrapper.attributes('data-direction')).toBeUndefined()
  })

  it('glues the minus sign to a value without the currency', () => {
    expect(render({ value: -50, bare: true }).text()).toBe('−50,00')
  })

  it.each([
    ['negative', -50],
    ['positive', 50],
  ])('writes a %s value the same way with or without signed and glued', (_, value) => {
    const expected = render({ value }).html()

    for (const flags of [{ signed: true }, { signed: false }, { glued: true }, { glued: false }]) {
      expect(render({ value, ...flags }).html()).toBe(expected)
    }
  })
})
