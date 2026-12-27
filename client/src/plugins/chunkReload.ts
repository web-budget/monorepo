import type { Router } from 'vue-router'
import { useNotification } from '@/composables/useNotification'

const RELOAD_KEY = 'webbudget.chunk-reload'

export function installChunkReload(router: Router) {
  const loadFailures = new WeakSet<Error>()
  let reloading = false

  window.addEventListener('vite:preloadError', (event) => loadFailures.add(event.payload))

  router.onError((error, to) => {
    console.error(error)
    if (reloading || !loadFailures.has(error)) {
      return
    }
    if (sessionStorage.getItem(RELOAD_KEY) === null) {
      reloading = true
      sessionStorage.setItem(RELOAD_KEY, to.fullPath)
      window.location.assign(window.location.origin + router.resolve(to.fullPath).href)
      return
    }
    if (to.name === '500') {
      useNotification().showError(
        'error.connection-failure.title',
        'error.connection-failure.details',
      )
      return
    }
    router.replace({ name: '500' }).catch(() => undefined)
  })

  router.afterEach((_to, _from, failure) => {
    if (!failure) {
      reloading = false
      sessionStorage.removeItem(RELOAD_KEY)
    }
  })
}
