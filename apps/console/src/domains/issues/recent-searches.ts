import { Option, Schema } from "effect"

import { readStored, writeStored } from "#/shared/lib/storage.ts"

const RECENT_SEARCH_LIMIT = 10

const searchesOf = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))

export function loadRecentSearches(key: string): string[] {
  return [
    ...Option.flatMap(readStored(key), (raw) => searchesOf(raw)).pipe(Option.getOrElse(() => [])),
  ]
}

export function recordRecentSearch(key: string, query: string): string[] {
  const next = [query, ...loadRecentSearches(key).filter((item) => item !== query)].slice(
    0,
    RECENT_SEARCH_LIMIT,
  )
  writeStored(key, JSON.stringify(next))
  return next
}
