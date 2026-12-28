import { describe, expect, it } from 'vitest'
import { typedValues } from '@/utils/typedValues'

describe('typedValues', () => {
  it('leaves out only the fields that were never filled in', () => {
    expect(typedValues({ name: 'Feira', value: 0, note: '', card: undefined })).toEqual({
      name: 'Feira',
      value: 0,
      note: '',
    })
  })
})
