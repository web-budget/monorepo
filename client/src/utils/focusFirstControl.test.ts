import { afterEach, describe, expect, it } from 'vitest'
import { focusFirstControl } from '@/utils/focusFirstControl'

function render(html: string) {
  document.body.innerHTML = html
}

describe('focusFirstControl', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('focuses the first enabled control of the form', () => {
    render(
      '<form><fieldset><input id="disabled" disabled><button role="combobox" id="select"></button><input id="text"></fieldset></form>',
    )

    focusFirstControl()

    expect(document.activeElement?.id).toBe('select')
  })

  it('focuses a text area', () => {
    render('<form><fieldset><textarea id="note"></textarea></fieldset></form>')

    focusFirstControl()

    expect(document.activeElement?.id).toBe('note')
  })

  it('does nothing when the page has no control', () => {
    render('<div></div>')

    expect(() => focusFirstControl()).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })
})
