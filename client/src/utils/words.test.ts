import { describe, expect, it } from 'vitest'
import { joinWords } from '@/utils/words'

describe('joinWords', () => {
  it('joins the words with commas and the conjunction before the last', () => {
    expect(joinWords([], 'e')).toBe('')
    expect(joinWords(['Novembro'], 'e')).toBe('Novembro')
    expect(joinWords(['Novembro', 'Dezembro'], 'e')).toBe('Novembro e Dezembro')
    expect(joinWords(['Outubro', 'Novembro', 'Dezembro'], 'e')).toBe('Outubro, Novembro e Dezembro')
  })
})
