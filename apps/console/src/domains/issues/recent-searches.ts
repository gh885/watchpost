const RECENT_SEARCH_LIMIT = 10

export function loadRecentSearches(key: string): string[] {
  if (typeof window === "undefined") return []
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]")
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : []
  } catch {
    return []
  }
}

export function recordRecentSearch(key: string, query: string): string[] {
  const next = [query, ...loadRecentSearches(key).filter((item) => item !== query)].slice(
    0,
    RECENT_SEARCH_LIMIT,
  )
  if (typeof window === "undefined") return next
  try {
    window.localStorage.setItem(key, JSON.stringify(next))
  } catch {
    return next
  }
  return next
}
