export function useTabChange(tab: () => string, narrowing: () => string[]) {
  let listedTab: string | undefined
  let countedNarrowing: string | undefined

  function markListed() {
    listedTab = tab()
  }

  function markCounted() {
    countedNarrowing = JSON.stringify(narrowing())
  }

  function narrowingChanged(): boolean {
    return countedNarrowing !== undefined && countedNarrowing !== JSON.stringify(narrowing())
  }

  function onlyTabChanged(): boolean {
    return listedTab !== undefined && listedTab !== tab() && !narrowingChanged()
  }

  return { markListed, markCounted, narrowingChanged, onlyTabChanged }
}
