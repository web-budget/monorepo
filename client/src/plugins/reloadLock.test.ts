import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createReloadLock } from './reloadLock'

const lock = createReloadLock('webbudget.test-reload')

function blocked(): never {
  throw new DOMException('The operation is insecure.', 'SecurityError')
}

describe('createReloadLock', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('takes the lock once and hands the pending reload over once', () => {
    expect(lock.acquire('security')).toBe(true)
    expect(lock.acquire('profile')).toBe(false)
    expect(lock.takePending()).toBe('security')
    expect(lock.takePending()).toBeNull()

    lock.release()

    expect(lock.acquire('profile')).toBe(true)
  })

  it.each(['getItem', 'setItem'] as const)(
    'never allows a reload nor finds one pending when %s is blocked',
    (operation) => {
      sessionStorage.setItem('webbudget.other', '')
      vi.spyOn(Storage.prototype, operation).mockImplementation(blocked)

      expect(lock.acquire('security')).toBe(false)
      expect(lock.takePending()).toBeNull()
    },
  )

  it('finds nothing pending when the pending reload cannot be cleared', () => {
    lock.acquire('security')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)

    expect(lock.takePending()).toBeNull()
  })

  it('releases without complaining when removeItem is blocked', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)

    expect(() => lock.release()).not.toThrow()
  })

  it('works as locked when the storage itself cannot be reached', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(blocked)

    expect(lock.acquire('security')).toBe(false)
    expect(lock.takePending()).toBeNull()
    expect(() => lock.release()).not.toThrow()
  })
})
