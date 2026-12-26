import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { importsApi } from '@/api/imports'
import { useImportsStore } from '@/stores/imports'
import { useServerErrors } from '@/composables/useServerErrors'
import { markHandled } from '@/utils/handledErrors'

export const IMPORT_POLLING_INTERVAL = 2000
export const IMPORT_POLLING_MAX_FAILURES = 5

export function useImportPolling(id: () => string) {
  const store = useImportsStore()
  const errors = useServerErrors()
  let timer: ReturnType<typeof setTimeout> | undefined
  const failures = ref(0)
  const gaveUp = computed(() => failures.value >= IMPORT_POLLING_MAX_FAILURES)
  let left = false

  function stop() {
    clearTimeout(timer)
  }

  function isProcessing() {
    return store.current?.id === id() && store.current.status === 'PROCESSING'
  }

  function canTryAgain(error: unknown) {
    return error instanceof ApiError && error.isUnavailable && isProcessing() && !gaveUp.value
  }

  async function fetchImport() {
    try {
      const found = await importsApi.findById(id())
      if (!left) {
        store.current = found
        failures.value = 0
      }
    } catch (error) {
      markHandled(error)
      if (left) {
        return
      }
      failures.value++
      if (!canTryAgain(error)) {
        throw error
      }
    }
  }

  async function load() {
    stop()
    const loaded = await errors.run(fetchImport)
    if (loaded && !left && isProcessing()) {
      timer = setTimeout(load, IMPORT_POLLING_INTERVAL)
    }
  }

  onMounted(load)
  onBeforeUnmount(() => {
    left = true
    stop()
  })

  return { messages: errors.messages, gaveUp }
}
