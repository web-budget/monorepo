import { computed, ref } from 'vue'
import { markHandled } from '@/utils/handledErrors'

export function usePending() {
  const pending = ref(0)
  const loading = computed(() => pending.value > 0)
  let generation = 0

  async function track<T>(operation: () => Promise<T>): Promise<T> {
    const issuedIn = generation
    pending.value++
    try {
      return await operation()
    } finally {
      if (issuedIn === generation) {
        pending.value--
      }
    }
  }

  function write<T>(operation: () => Promise<T>, apply: (value: T) => void): Promise<T> {
    const issuedIn = generation
    return track(async () => {
      const value = await operation()
      if (issuedIn === generation) {
        apply(value)
      }
      return value
    })
  }

  function latestOnly() {
    let requests = 0
    let newest: Promise<unknown>
    return function load<T>(
      fetch: () => Promise<T>,
      apply: (value: T) => void,
      onFailure?: () => void,
    ): Promise<T> {
      const issuedIn = generation
      const request = ++requests
      const superseded = () => issuedIn === generation && request !== requests
      const answer = (async () => {
        let value: T
        try {
          value = await fetch()
        } catch (error) {
          if (superseded()) {
            markHandled(error)
            return newest as Promise<T>
          }
          if (issuedIn === generation) {
            onFailure?.()
          }
          throw error
        }
        if (superseded()) {
          return newest as Promise<T>
        }
        if (issuedIn === generation) {
          apply(value)
        }
        return value
      })()
      newest = answer
      return answer
    }
  }

  function latest() {
    const load = latestOnly()
    return <T>(
      fetch: () => Promise<T>,
      apply: (value: T) => void,
      onFailure?: () => void,
    ): Promise<T> => track(() => load(fetch, apply, onFailure))
  }

  function dismissible() {
    let requests = 0
    async function open<T>(fetch: () => Promise<T>, apply: (value: T) => void): Promise<void> {
      const issuedIn = generation
      const request = ++requests
      const wanted = () => issuedIn === generation && request === requests
      let value: T
      try {
        value = await fetch()
      } catch (error) {
        if (wanted()) {
          throw error
        }
        markHandled(error)
        return
      }
      if (wanted()) {
        apply(value)
      }
    }
    function dismiss() {
      requests++
    }
    return { open, dismiss }
  }

  function discard() {
    generation++
    pending.value = 0
  }

  return { loading, track, write, latestOnly, latest, dismissible, discard }
}
