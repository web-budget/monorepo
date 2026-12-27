export function joinWords(words: string[], conjunction: string): string {
  if (words.length < 2) {
    return words.join('')
  }
  return `${words.slice(0, -1).join(', ')} ${conjunction} ${words[words.length - 1]}`
}
