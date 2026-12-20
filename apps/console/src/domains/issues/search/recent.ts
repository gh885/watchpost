import { Option, Schema } from "effect"

import { readStoredJson, writeStoredJson } from "#/shared/lib/storage.ts"

const RECENT_SEARCH_LIMIT = 10

const RecentSearchesSchema = Schema.Array(Schema.String)

export function loadRecentSearches(key: string): string[] {
  return [...Option.getOrElse(readStoredJson(key, RecentSearchesSchema), () => [])]
}

export function recordRecentSearch(key: string, query: string): string[] {
  const next = [query, ...loadRecentSearches(key).filter((item) => item !== query)].slice(
    0,
    RECENT_SEARCH_LIMIT,
  )
  writeStoredJson(key, next)
  return next
}
