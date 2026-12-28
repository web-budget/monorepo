import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import AdvancedFiltersSheet from '@/components/listing/AdvancedFiltersSheet.vue'
import i18n from '@/locales'
import { useCompactViewport } from '@/test/crud'

const KEYS = ['minValue', 'maxValue', 'from', 'to']

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function wait(milliseconds: number) {
  return new Promise((done) => setTimeout(done, milliseconds))
}

function render(props: Record<string, unknown> = {}) {
  const count = vi.fn<(draft: Record<string, string>) => Promise<number | null>>(() =>
    Promise.resolve(6),
  )
  const wrapper = mount(AdvancedFiltersSheet, {
    props: {
      open: false,
      applied: {},
      keys: KEYS,
      currentCount: 9,
      count,
      viewLabel: (total: number) => `Ver ${total} transferências`,
      'onUpdate:open': (open: boolean) => wrapper.setProps({ open }),
      ...props,
    },
    slots: {
      default: ({
        draft,
        set,
      }: {
        draft: Record<string, string>
        set: (...args: string[]) => void
      }) =>
        h('div', [
          h('span', { 'data-slot': 'draft' }, JSON.stringify(draft)),
          h('button', { 'data-slot': 'set-min', onClick: () => set('minValue', '100') }, 'min'),
          h('button', { 'data-slot': 'set-max', onClick: () => set('maxValue', '500') }, 'max'),
          h('button', { 'data-slot': 'unset-min', onClick: () => set('minValue', '') }, 'unset'),
        ]),
    },
    attachTo: document.body,
    global: { plugins: [i18n] },
  })
  return { wrapper, count }
}

function part(slot: string) {
  return document.body.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!
}

function draftText() {
  return part('draft').textContent
}

function footerButtons() {
  return [
    ...document.body.querySelectorAll<HTMLButtonElement>(
      '[data-slot="advanced-filters-sheet"] button',
    ),
  ]
}

function footerButton(text: string) {
  return footerButtons().find((button) => button.textContent?.trim() === text)!
}

async function open(wrapper: ReturnType<typeof render>['wrapper']) {
  await wrapper.setProps({ open: true })
  await flushPromises()
}

describe('AdvancedFiltersSheet', () => {
  it('describes the sheet for screen readers', async () => {
    const { wrapper } = render()

    await wrapper.setProps({ open: true })
    await flushPromises()

    const describedBy = part('advanced-filters-sheet').getAttribute('aria-describedby')!
    expect(document.getElementById(describedBy)?.textContent?.trim()).toBe(
      'Filtros adicionais da lista.',
    )
  })

  beforeEach(() => {
    document.body.replaceChildren()
  })

  afterEach(() => {
    useCompactViewport(false)
  })

  it('draws nothing while it is closed', () => {
    render()

    expect(document.body.querySelector('[data-slot="advanced-filters-sheet"]')).toBeNull()
  })

  it('opens from the right with 400px, the title and a localized close button', async () => {
    const { wrapper } = render()

    await open(wrapper)

    const sheet = part('advanced-filters-sheet')
    expect(sheet.textContent).toContain('Filtros avançados')
    expect(sheet.className).toContain('w-100')
    expect(sheet.className).toContain('sm:max-w-100')
    expect(sheet.className).toContain('slide-in-from-right')
    expect(sheet.querySelector('button .sr-only')!.textContent).toBe('Fechar')
    expect(document.body.querySelector('[data-slot="sheet-overlay"]')).not.toBeNull()
  })

  it('opens from the bottom with up to 88% of the height on a phone', async () => {
    useCompactViewport(true)
    const { wrapper } = render()

    await open(wrapper)

    const sheet = part('advanced-filters-sheet')
    expect(sheet.className).toContain('slide-in-from-bottom')
    expect(sheet.className).toContain('max-h-[88dvh]')
    expect(sheet.className).toContain('rounded-t-lg')
  })

  it('starts from a copy of the applied filters of the drawer, ignoring the other ones', async () => {
    const { wrapper } = render({ applied: { from: '2026-11-01', origin: 'w-1', minValue: '' } })

    await open(wrapper)

    expect(draftText()).toBe('{"from":"2026-11-01"}')
    expect(footerButton('Ver 9 transferências')).toBeDefined()
  })

  it('counts the transfers of the copy and shows the total in the main button, applying nothing', async () => {
    const { wrapper, count } = render()
    await open(wrapper)

    part('set-min').click()
    part('set-max').click()
    await wait(300)
    await flushPromises()

    expect(count).toHaveBeenCalledTimes(1)
    expect(count).toHaveBeenCalledWith({ minValue: '100', maxValue: '500' })
    expect(footerButton('Ver 6 transferências')).toBeDefined()
    expect(wrapper.emitted('apply')).toBeUndefined()
    expect(wrapper.props('open')).toBe(true)
  })

  it('applies the copy only with the main button, which closes the sheet', async () => {
    const { wrapper } = render()
    await open(wrapper)
    part('set-min').click()
    await flushPromises()

    footerButton('Ver 9 transferências').click()
    await flushPromises()

    expect(wrapper.emitted('apply')).toEqual([[{ minValue: '100' }]])
    expect(wrapper.props('open')).toBe(false)
  })

  it('discards the copy when it is closed with the X, and starts again from the applied ones', async () => {
    const { wrapper } = render({ applied: { from: '2026-11-01' } })
    await open(wrapper)
    part('set-min').click()
    await flushPromises()
    expect(draftText()).toBe('{"minValue":"100","from":"2026-11-01"}')

    document.body
      .querySelector<HTMLElement>('[data-slot="advanced-filters-sheet"] > button:last-child')!
      .click()
    await flushPromises()
    expect(wrapper.props('open')).toBe(false)
    expect(wrapper.emitted('apply')).toBeUndefined()

    await open(wrapper)
    expect(draftText()).toBe('{"from":"2026-11-01"}')
  })

  it('discards the copy when it is closed with the dimmed page or with Esc', async () => {
    const { wrapper } = render()
    await open(wrapper)
    part('set-min').click()
    await flushPromises()

    part('advanced-filters-sheet').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await flushPromises()
    expect(wrapper.props('open')).toBe(false)
    expect(wrapper.emitted('apply')).toBeUndefined()

    await open(wrapper)
    expect(draftText()).toBe('{}')
  })

  it('clears only the copy with Limpar, which is off while nothing is chosen', async () => {
    const { wrapper, count } = render({ applied: { from: '2026-11-01' } })
    await open(wrapper)
    expect(footerButton('Limpar').disabled).toBe(false)

    footerButton('Limpar').click()
    await flushPromises()

    expect(draftText()).toBe('{}')
    expect(footerButton('Limpar').disabled).toBe(true)
    expect(wrapper.emitted('apply')).toBeUndefined()
    await wait(300)
    expect(count).toHaveBeenCalledWith({})
  })

  it('goes back to the total of the table, without asking, when the copy is the applied filters again', async () => {
    const { wrapper, count } = render({ applied: { minValue: '100' } })
    await open(wrapper)
    part('unset-min').click()
    await wait(300)
    await flushPromises()
    expect(count).toHaveBeenCalledTimes(1)
    expect(footerButton('Ver 6 transferências')).toBeDefined()

    part('set-min').click()
    await wait(300)
    await flushPromises()

    expect(count).toHaveBeenCalledTimes(1)
    expect(footerButton('Ver 9 transferências')).toBeDefined()
  })

  it('shows the answer to the last choice when an older answer arrives later', async () => {
    const slow = deferred<number | null>()
    const fast = deferred<number | null>()
    const count = vi
      .fn<(draft: Record<string, string>) => Promise<number | null>>()
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise)
    const { wrapper } = render({ count })
    await open(wrapper)

    part('set-min').click()
    await wait(300)
    part('set-max').click()
    await wait(300)
    fast.resolve(3)
    await flushPromises()
    slow.resolve(99)
    await flushPromises()

    expect(footerButton('Ver 3 transferências')).toBeDefined()
  })

  it('ignores the answer of a choice that was replaced before its own count started', async () => {
    const first = deferred<number | null>()
    const second = deferred<number | null>()
    const count = vi
      .fn<(draft: Record<string, string>) => Promise<number | null>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const { wrapper } = render({ count })
    await open(wrapper)

    part('set-min').click()
    await wait(300)
    part('set-max').click()
    first.resolve(99)
    await flushPromises()

    expect(footerButton('Ver 9 transferências')).toBeDefined()
    await wait(300)
    second.resolve(4)
    await flushPromises()
    expect(footerButton('Ver 4 transferências')).toBeDefined()
  })

  it('keeps the last total when the count fails', async () => {
    const { wrapper } = render({
      count: vi.fn<(draft: Record<string, string>) => Promise<number | null>>(() =>
        Promise.resolve(null),
      ),
    })
    await open(wrapper)

    part('set-min').click()
    await wait(300)
    await flushPromises()

    expect(footerButton('Ver 9 transferências')).toBeDefined()
  })
})

describe('AdvancedFiltersSheet closed before counting', () => {
  beforeEach(() => {
    useCompactViewport(false)
    document.body.replaceChildren()
  })

  it('drops the count that was still waiting when the drawer is closed', async () => {
    const { wrapper, count } = render()
    await open(wrapper)

    part('set-min').click()
    await flushPromises()
    await wrapper.setProps({ open: false })
    await wait(300)

    expect(count).not.toHaveBeenCalled()
  })
})
