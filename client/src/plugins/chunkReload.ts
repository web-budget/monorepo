import type { Router } from 'vue-router'
import { useNotification } from '@/composables/useNotification'
import { createReloadLock } from '@/plugins/reloadLock'

const routeReload = createReloadLock('webbudget.chunk-reload')

export function installChunkReload(router: Router) {
  const loadFailures = new WeakSet<Error>()
  let reloading = false

  window.addEventListener('vite:preloadError', (event) => loadFailures.add(event.payload))

  router.onError((error, to) => {
    console.error(error)
    if (reloading || !loadFailures.has(error)) {
      return
    }
    if (routeReload.acquire(to.fullPath)) {
      reloading = true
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
      routeReload.release()
    }
  })
}
