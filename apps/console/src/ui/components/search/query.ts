import { tokenizeSearchQuery } from "@watchpost/issues"

export type SearchToken =
  | { type: "filter"; key: string; value: string; negated: boolean }
  | { type: "text"; value: string }

export interface SearchFilterValueOption {
  value: string
  label?: string
  description?: string
  count?: number
}

export type SearchFilterKeyType = "string" | "date" | "number" | "boolean"

export interface SearchFilterKeyOption {
  key: string
  label?: string
  description?: string
  type?: SearchFilterKeyType
  values?: readonly SearchFilterValueOption[]
  getValues?: (search: string, signal?: AbortSignal) => Promise<readonly SearchFilterValueOption[]>
}

export interface SearchFilterKeySection {
  label?: string
  keys: readonly SearchFilterKeyOption[]
}

const FILTER_TOKEN_PATTERN = /^(-?)([A-Za-z][A-Za-z0-9_.]*):(.+)$/

const quoteValue = (value: string): string => `"${value.replace(/"/g, '\\"')}"`

const quoteIfNeeded = (value: string): string =>
  value === "" || /[\s"]/.test(value) ? quoteValue(value) : value

export function parseSearchQuery(query: string): SearchToken[] {
  return tokenizeSearchQuery(query, { negateText: false }).map((token) =>
    token.type === "filter" ? token : { type: "text", value: token.value },
  )
}

export function serializeSearchToken(token: SearchToken): string {
  if (token.type === "text") {
    return FILTER_TOKEN_PATTERN.test(token.value)
      ? quoteValue(token.value)
      : quoteIfNeeded(token.value)
  }
  return `${token.negated ? "-" : ""}${token.key}:${quoteIfNeeded(token.value)}`
}

export function serializeSearchQuery(tokens: readonly SearchToken[]): string {
  return tokens.map(serializeSearchToken).join(" ")
}

export function findSearchFilterKey(
  sections: readonly SearchFilterKeySection[],
  key: string,
): SearchFilterKeyOption | undefined {
  const wanted = key.toLowerCase()
  for (const section of sections) {
    const found = section.keys.find((option) => option.key.toLowerCase() === wanted)
    if (found) return found
  }
  return undefined
}

export function isSearchTokenInvalid(
  token: SearchToken,
  sections: readonly SearchFilterKeySection[],
): boolean {
  if (token.type === "text") return false
  const filterKey = findSearchFilterKey(sections, token.key)
  if (!filterKey) return true
  if (!filterKey.values) return token.value === ""
  const wanted = token.value.toLowerCase()
  return !filterKey.values.some((option) => option.value.toLowerCase() === wanted)
}
