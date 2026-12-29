import { useEventListener, useMutationObserver } from '@vueuse/core'
import { watch } from 'vue'
import type { Ref } from 'vue'

export function useFitSteps(target: Readonly<Ref<HTMLElement | null>>, steps: readonly string[]) {
  function fit() {
    const element = target.value
    if (element === null) {
      return
    }
    const scrolled = [element.parentElement, ...element.querySelectorAll('*')].flatMap((node) =>
      node !== null && node.scrollTop > 0 ? [{ node, top: node.scrollTop }] : [],
    )
    steps.forEach((step) => element.removeAttribute(step))
    for (const step of steps) {
      if (element.scrollHeight <= element.clientHeight) {
        break
      }
      element.setAttribute(step, '')
    }
    scrolled.forEach(({ node, top }) => {
      node.scrollTop = top
    })
  }

  watch(target, fit, { flush: 'post' })
  useMutationObserver(target, fit, { childList: true, subtree: true, characterData: true })
  useEventListener(window, 'resize', fit)
}
