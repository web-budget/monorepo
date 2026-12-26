import { describe, expect, it } from 'vitest'
import { latestOnly } from './latestOnly'

describe('latestOnly', () => {
  it('drops the answer of a request that a newer one overtook', async () => {
    const apply = latestOnly()
    const applied: string[] = []
    let answerFirst: (value: string) => void = () => undefined

    const first = apply(
      () => new Promise<string>((resolve) => (answerFirst = resolve)),
      (value) => applied.push(value),
    )
    await apply(
      async () => 'second',
      (value) => applied.push(value),
    )
    answerFirst('first')
    await first

    expect(applied).toEqual(['second'])
  })
})
