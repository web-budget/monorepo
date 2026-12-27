export function latestOnly() {
  let requests = 0
  return async <T>(load: () => Promise<T>, apply: (value: T) => void): Promise<void> => {
    const request = ++requests
    const value = await load()
    if (request === requests) {
      apply(value)
    }
  }
}
