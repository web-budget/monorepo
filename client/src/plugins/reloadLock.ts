export function createReloadLock(key: string) {
  return {
    acquire(pending: string): boolean {
      if (sessionStorage.getItem(key) !== null) return false
      sessionStorage.setItem(key, pending)
      return true
    },
    takePending(): string | null {
      const pending = sessionStorage.getItem(key)
      if (!pending) return null
      sessionStorage.setItem(key, '')
      return pending
    },
    release(): void {
      sessionStorage.removeItem(key)
    },
  }
}
