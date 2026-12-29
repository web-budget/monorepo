import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { effectScope, shallowRef } from 'vue'
import { useFitSteps } from '@/composables/useFitSteps'

const STEPS = ['data-tight', 'data-compact', 'data-short']
const AVAILABLE_HEIGHT = 100

function block(heights: () => number[]) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  Object.defineProperty(element, 'clientHeight', { get: () => AVAILABLE_HEIGHT })
  Object.defineProperty(element, 'scrollHeight', {
    get: () => heights()[STEPS.filter((step) => element.hasAttribute(step)).length],
  })
  return element
}

async function fitting(element: HTMLElement) {
  const scope = effectScope()
  const target = shallowRef<HTMLElement | null>(null)
  scope.run(() => useFitSteps(target, STEPS))
  target.value = element
  await flushPromises()
  return scope
}

function applied(element: HTMLElement) {
  return STEPS.filter((step) => element.hasAttribute(step))
}

describe('useFitSteps', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('applies nothing while the content fits', async () => {
    const element = block(() => [100, 90, 80, 70])
    const scope = await fitting(element)
    expect(applied(element)).toEqual([])
    scope.stop()
  })

  it.each([
    [[130, 100, 90, 80], ['data-tight']],
    [
      [150, 130, 100, 90],
      ['data-tight', 'data-compact'],
    ],
    [
      [170, 150, 130, 100],
      ['data-tight', 'data-compact', 'data-short'],
    ],
    [
      [300, 280, 260, 240],
      ['data-tight', 'data-compact', 'data-short'],
    ],
  ])('applies the steps in order until the content of heights %j fits', async (heights, steps) => {
    const element = block(() => heights)
    const scope = await fitting(element)
    expect(applied(element)).toEqual(steps)
    scope.stop()
  })

  it('takes the steps back when the content changes and fits again', async () => {
    let heights = [150, 130, 100, 90]
    const element = block(() => heights)
    const scope = await fitting(element)

    heights = [90, 80, 70, 60]
    element.append(document.createElement('p'))
    await flushPromises()

    expect(applied(element)).toEqual([])
    scope.stop()
  })

  it('measures again when the window is resized', async () => {
    let heights = [90, 80, 70, 60]
    const element = block(() => heights)
    const scope = await fitting(element)

    heights = [130, 100, 90, 80]
    window.dispatchEvent(new Event('resize'))

    expect(applied(element)).toEqual(['data-tight'])
    scope.stop()
  })

  it('keeps where each list was scrolled to while measuring', async () => {
    const element = block(() => [150, 130, 100, 90])
    const list = element.appendChild(document.createElement('div'))
    let position = 40
    Object.defineProperty(list, 'scrollTop', {
      get: () => position,
      set: (value: number) => {
        position = value
      },
    })
    const scope = await fitting(element)

    element.removeAttribute = (name: string) => {
      position = 0
      HTMLElement.prototype.removeAttribute.call(element, name)
    }
    window.dispatchEvent(new Event('resize'))

    expect(position).toBe(40)
    scope.stop()
  })
})
