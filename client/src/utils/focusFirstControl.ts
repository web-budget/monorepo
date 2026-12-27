const FIRST_CONTROL = 'form fieldset :is(input, textarea, button[role="combobox"]):not([disabled])'

export function focusFirstControl() {
  document.querySelector<HTMLElement>(FIRST_CONTROL)?.focus()
}

export function focusFirstInvalidControl() {
  document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
}
