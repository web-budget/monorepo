import { describe, expect, it } from 'vitest'
import { isHandled } from '@/utils/handledErrors'
import { safely } from '@/utils/safely'

describe('safely', () => {
  it('returns what the operation returns', async () => {
    await expect(safely(() => Promise.resolve(2))).resolves.toBe(2)
  })

  it('returns nothing on a failure and marks it as handled', async () => {
    const failure = new Error('offline')

    await expect(safely(() => Promise.reject(failure))).resolves.toBeNull()
    expect(isHandled(failure)).toBe(true)
  })
})
