import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { ApiError } from '@/api/client'
import { importsApi } from '@/api/imports'
import {
  IMPORT_POLLING_INTERVAL,
  IMPORT_POLLING_MAX_FAILURES,
  useImportPolling,
} from '@/composables/useImportPolling'
import { useImportsStore } from '@/stores/imports'
import { problem } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'
import type { ImportStatus, ImportView } from '@/types'
import { isHandled } from '@/utils/handledErrors'

vi.mock('@/api/imports')

function importWith(status: ImportStatus) {
  return { id: 'i-1', status } as ImportView
}

function deferred() {
  let resolve: (value: ImportView) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<ImportView>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

function messagesOf(wrapper: ReturnType<typeof mountPolling>) {
  return (wrapper.vm as unknown as { messages: string[] }).messages
}

function mountPolling() {
  const Host = defineComponent({
    setup() {
      return useImportPolling(() => 'i-1')
    },
    render: () => h('div'),
  })
  return mount(Host, { global: { plugins: createTestPlugins({ stubActions: false }).plugins } })
}

describe('useImportPolling', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks again while the import is processing and stops when it is not', async () => {
    vi.mocked(importsApi.findById)
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockResolvedValueOnce(importWith('READY'))

    mountPolling()
    await flushPromises()

    expect(importsApi.findById).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 3)

    expect(importsApi.findById).toHaveBeenCalledTimes(3)
    expect(importsApi.findById).toHaveBeenCalledWith('i-1')
  })

  it('stops asking when the screen is left', async () => {
    vi.mocked(importsApi.findById).mockResolvedValue(importWith('PROCESSING'))

    const wrapper = mountPolling()
    await flushPromises()
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 3)

    expect(importsApi.findById).toHaveBeenCalledTimes(1)
  })

  it('neither asks again nor keeps the answer that arrives after the screen is left', async () => {
    const late = deferred()
    vi.mocked(importsApi.findById)
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockReturnValueOnce(late.promise)

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)
    wrapper.unmount()
    late.resolve(importWith('READY'))
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 3)

    expect(importsApi.findById).toHaveBeenCalledTimes(2)
    expect(useImportsStore().current?.status).toBe('PROCESSING')
  })

  it('does not ask again nor warn about the failure that arrives after the screen is left', async () => {
    const late = deferred()
    const failure = problem(500)
    vi.mocked(importsApi.findById)
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockReturnValueOnce(late.promise)

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)
    wrapper.unmount()
    late.reject(failure)
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 3)

    expect(importsApi.findById).toHaveBeenCalledTimes(2)
    expect(isHandled(failure)).toBe(true)
  })

  it.each([
    ['the network fails', problem(503)],
    ['the server does not answer', new ApiError(null, null)],
  ])('asks again in silence when %s', async (_situation, failure) => {
    vi.mocked(importsApi.findById)
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(importWith('READY'))

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)

    expect(messagesOf(wrapper)).toHaveLength(0)
    expect(isHandled(failure)).toBe(true)

    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL)

    expect(useImportsStore().current?.status).toBe('READY')
    expect(messagesOf(wrapper)).toHaveLength(0)
  })

  it('shows the error and stops asking after too many failures in a row', async () => {
    vi.mocked(importsApi.findById)
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockRejectedValue(problem(500))

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * (IMPORT_POLLING_MAX_FAILURES - 1))

    expect(messagesOf(wrapper)).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 4)

    expect(importsApi.findById).toHaveBeenCalledTimes(IMPORT_POLLING_MAX_FAILURES + 1)
    expect(messagesOf(wrapper)).toHaveLength(1)
  })

  it('counts the failures again after an answer', async () => {
    const findById = vi.mocked(importsApi.findById)
    findById.mockResolvedValueOnce(importWith('PROCESSING'))
    for (let failure = 1; failure < IMPORT_POLLING_MAX_FAILURES; failure++) {
      findById.mockRejectedValueOnce(problem(500))
    }
    findById
      .mockResolvedValueOnce(importWith('PROCESSING'))
      .mockRejectedValueOnce(problem(500))
      .mockResolvedValueOnce(importWith('READY'))

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * (IMPORT_POLLING_MAX_FAILURES + 2))

    expect(useImportsStore().current?.status).toBe('READY')
    expect(messagesOf(wrapper)).toHaveLength(0)
  })

  it.each([
    ['the first call fails', [problem(500)]],
    ['the import is gone while processing', [importWith('PROCESSING'), problem(404)]],
  ])('shows the error at once when %s', async (_situation, answers) => {
    for (const answer of answers) {
      vi.mocked(importsApi.findById).mockImplementationOnce(() =>
        answer instanceof ApiError ? Promise.reject(answer) : Promise.resolve(answer),
      )
    }

    const wrapper = mountPolling()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(IMPORT_POLLING_INTERVAL * 4)

    expect(importsApi.findById).toHaveBeenCalledTimes(answers.length)
    expect(messagesOf(wrapper)).toHaveLength(1)
  })
})
