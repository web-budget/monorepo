import { describe, expect, it, vi } from 'vitest'
import { usePending } from '@/composables/usePending'
import { deferred } from '@/test/deferred'
import { isHandled } from '@/utils/handledErrors'

function collector() {
  const applied: string[] = []
  return { applied, apply: (value: string) => applied.push(value) }
}

describe('usePending', () => {
  it('counts the operations in flight', async () => {
    const { loading, track } = usePending()
    const first = deferred<void>()
    const second = deferred<void>()

    const running = [track(() => first.promise), track(() => second.promise)]
    expect(loading.value).toBe(true)

    first.resolve()
    await running[0]
    expect(loading.value).toBe(true)

    second.resolve()
    await running[1]
    expect(loading.value).toBe(false)
  })

  it('applies only the latest request when two are answered out of order', async () => {
    const pending = usePending()
    const load = pending.latest()
    const { applied, apply } = collector()
    const first = deferred<string>()
    const second = deferred<string>()

    const older = load(() => first.promise, apply)
    const newer = load(() => second.promise, apply)
    second.resolve('second')
    await newer
    first.resolve('first')

    await expect(older).resolves.toBe('second')
    expect(applied).toEqual(['second'])
    expect(pending.loading.value).toBe(false)
  })

  it('makes an overtaken request wait for the newer one', async () => {
    const pending = usePending()
    const load = pending.latest()
    const { applied, apply } = collector()
    const first = deferred<string>()
    const second = deferred<string>()

    const older = load(() => first.promise, apply)
    const newer = load(() => second.promise, apply)
    first.resolve('first')
    expect(applied).toEqual([])
    second.resolve('second')

    await expect(older).resolves.toBe('second')
    await expect(newer).resolves.toBe('second')
    expect(applied).toEqual(['second'])
  })

  it('drops the failure of an overtaken request and silences its toast', async () => {
    const load = usePending().latestOnly()
    const { apply } = collector()
    const first = deferred<string>()
    const failure = new Error('late')

    const older = load(() => first.promise, apply)
    const newer = load(async () => 'second', apply)
    first.reject(failure)

    await expect(older).resolves.toBe('second')
    await newer
    expect(isHandled(failure)).toBe(true)
  })

  it('gives an overtaken request the failure of the newer one', async () => {
    const load = usePending().latestOnly()
    const { apply } = collector()
    const first = deferred<string>()
    const failure = new Error('newest')

    const older = load(() => first.promise, apply)
    const newer = load(() => Promise.reject(failure), apply)
    first.resolve('first')

    await expect(newer).rejects.toBe(failure)
    await expect(older).rejects.toBe(failure)
  })

  it('tells about the failure of the latest request only, and not of one issued before discard', async () => {
    const pending = usePending()
    const load = pending.latest()
    const { apply } = collector()
    const onFailure = vi.fn<() => void>()
    const superseded = deferred<string>()
    const older = load(() => superseded.promise, apply, onFailure)
    await load(async () => 'newer', apply, onFailure)
    superseded.reject(new Error('superseded'))
    await older
    const forgotten = deferred<string>()
    const discarded = load(() => forgotten.promise, apply, onFailure)
    pending.discard()
    forgotten.reject(new Error('forgotten'))
    await expect(discarded).rejects.toThrow('forgotten')
    expect(onFailure).not.toHaveBeenCalled()

    await expect(load(() => Promise.reject(new Error('latest')), apply, onFailure)).rejects.toThrow(
      'latest',
    )

    expect(onFailure).toHaveBeenCalledOnce()
  })

  it('propagates the failure of the latest request, even when it is thrown right away', async () => {
    const load = usePending().latestOnly()
    const failure = new Error('now')

    await expect(
      load(
        () => {
          throw failure
        },
        () => undefined,
      ),
    ).rejects.toBe(failure)
  })

  it('keeps separate sequences from overtaking each other', async () => {
    const pending = usePending()
    const list = pending.latestOnly()
    const summary = pending.latestOnly()
    const { applied, apply } = collector()

    await Promise.all([list(async () => 'list', apply), summary(async () => 'summary', apply)])

    expect(applied).toEqual(['list', 'summary'])
  })

  it('writes the answer of a mutation', async () => {
    const { write } = usePending()
    const { applied, apply } = collector()

    await expect(write(async () => 'saved', apply)).resolves.toBe('saved')

    expect(applied).toEqual(['saved'])
  })

  it('writes nothing that was in flight when it was discarded', async () => {
    const pending = usePending()
    const load = pending.latest()
    const { applied, apply } = collector()
    const loaded = deferred<string>()
    const saved = deferred<string>()

    const reading = load(() => loaded.promise, apply)
    const writing = pending.write(() => saved.promise, apply)
    pending.discard()
    expect(pending.loading.value).toBe(false)
    loaded.resolve('loaded')
    saved.resolve('saved')

    await expect(reading).resolves.toBe('loaded')
    await expect(writing).resolves.toBe('saved')
    expect(applied).toEqual([])
    expect(pending.loading.value).toBe(false)
  })

  it('still fails a discarded request that fails', async () => {
    const pending = usePending()
    const load = pending.latest()
    const answer = deferred<string>()
    const failure = new Error('gone')

    const reading = load(
      () => answer.promise,
      () => undefined,
    )
    pending.discard()
    answer.reject(failure)

    await expect(reading).rejects.toBe(failure)
  })
})

describe('usePending dismissible loads', () => {
  it('applies the answer of the request still wanted', async () => {
    const { open } = usePending().dismissible()
    const applied: string[] = []

    await open(
      () => Promise.resolve('first'),
      (value) => applied.push(value),
    )

    expect(applied).toEqual(['first'])
  })

  it('fails when the request still wanted fails', async () => {
    const { open } = usePending().dismissible()
    const failure = new Error('gone')

    await expect(
      open(
        () => Promise.reject(failure),
        () => undefined,
      ),
    ).rejects.toBe(failure)
  })

  it.each([
    ['dismissed', (_: ReturnType<typeof usePending>, dismiss: () => void) => dismiss()],
    ['discarded', (pending: ReturnType<typeof usePending>) => pending.discard()],
  ])('keeps quiet about the answer of a %s request', async (_, leave) => {
    const pending = usePending()
    const { open, dismiss } = pending.dismissible()
    const succeeding = deferred<string>()
    const failing = deferred<string>()
    const failure = new Error('gone')
    const applied: string[] = []
    const apply = (value: string) => applied.push(value)

    const first = open(() => succeeding.promise, apply)
    leave(pending, dismiss)
    succeeding.resolve('late')
    await first
    const second = open(() => failing.promise, apply)
    leave(pending, dismiss)
    failing.reject(failure)

    await expect(second).resolves.toBeUndefined()
    expect(applied).toEqual([])
    expect(isHandled(failure)).toBe(true)
  })

  it('wants only the latest request', async () => {
    const { open } = usePending().dismissible()
    const older = deferred<string>()
    const applied: string[] = []
    const apply = (value: string) => applied.push(value)

    const first = open(() => older.promise, apply)
    await open(() => Promise.resolve('newer'), apply)
    older.resolve('older')
    await first

    expect(applied).toEqual(['newer'])
  })
})
