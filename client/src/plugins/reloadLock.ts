export function createReloadLock(key: string) {
  return {
    acquire(pending: string): boolean {
      try {
        if (sessionStorage.getItem(key) !== null) return false
        sessionStorage.setItem(key, pending)
        return true
      } catch {
        return false
      }
    },
    takePending(): string | null {
      try {
        const pending = sessionStorage.getItem(key)
        if (!pending) return null
        sessionStorage.setItem(key, '')
        return pending
      } catch {
        return null
      }
    },
    release(): void {
      try {
        sessionStorage.removeItem(key)
      } catch {
        return
      }
    },
  }
}
