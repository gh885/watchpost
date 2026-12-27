export type SearchTokenInvalid = {
  readonly type: string
  readonly reason: string
  readonly expected?: readonly string[] | undefined
}

export type SearchToken =
  | {
      readonly type: "filter"
      readonly key: string
      readonly value: string
      readonly negated: boolean
      readonly operator?: string | undefined
      readonly explicit?: boolean | undefined
      readonly invalid?: SearchTokenInvalid | undefined
    }
  | {
      readonly type: "text"
      readonly value: string
      readonly invalid?: SearchTokenInvalid | undefined
    }
  | {
      readonly type: "raw"
      readonly value: string
      readonly invalid?: SearchTokenInvalid | undefined
    }

export interface SearchFilterValueOption {
  value: string
  label?: string | undefined
  description?: string | undefined
  count?: number | undefined
}

export type SearchFilterKeyType = "string" | "date" | "number" | "boolean"

export interface SearchFilterKeyOption {
  key: string
  label?: string | undefined
  description?: string | undefined
  type?: SearchFilterKeyType | undefined
  values?: readonly SearchFilterValueOption[] | undefined
  getValues?:
    | ((search: string, signal?: AbortSignal) => Promise<readonly SearchFilterValueOption[]>)
    | undefined
}

export interface SearchFilterKeySection {
  label?: string | undefined
  keys: readonly SearchFilterKeyOption[]
}

export type SearchSuggestion =
  | { readonly kind: "recent"; readonly query: string }
  | { readonly kind: "key"; readonly filterKey: SearchFilterKeyOption }
  | {
      readonly kind: "value"
      readonly filterKey: SearchFilterKeyOption
      readonly value: string
      readonly label: string
      readonly description?: string | undefined
      readonly count?: number | undefined
      readonly negated: boolean
    }

export interface SuggestionGroup {
  readonly [key: string]: unknown
  readonly label?: string | undefined
  readonly items: readonly SearchSuggestion[]
}

export type DraftContext =
  | { readonly kind: "keys"; readonly query: string }
  | {
      readonly kind: "values"
      readonly filterKey: SearchFilterKeyOption
      readonly valuePart: string
      readonly negated: boolean
    }
  | { readonly kind: "none" }

const FILTER_TOKEN_PATTERN = /^!?[A-Za-z][A-Za-z0-9_.-]*:/u
const RESERVED_TEXT_PATTERN = /^(AND|OR)$/iu

const quoteValue = (value: string): string => `"${value.replaceAll('"', '\\"')}"`

const quoteIfNeeded = (value: string): string =>
  value === "" || /[()\s"]/u.test(value) || RESERVED_TEXT_PATTERN.test(value)
    ? quoteValue(value)
    : value

const quoteKey = (key: string): string => (/^[A-Za-z0-9_.-]+$/u.test(key) ? key : quoteValue(key))

const isListValue = (value: string): boolean => value.startsWith("[") && value.endsWith("]")

export function serializeSearchToken(token: SearchToken): string {
  if (token.type === "raw") return token.value
  if (token.type === "text") {
    return FILTER_TOKEN_PATTERN.test(token.value)
      ? quoteValue(token.value)
      : quoteIfNeeded(token.value)
  }
  const key = token.explicit === true ? `tags[${quoteKey(token.key)}]` : quoteKey(token.key)
  const value = isListValue(token.value) ? token.value : quoteIfNeeded(token.value)
  return `${token.negated ? "!" : ""}${key}:${token.operator ?? ""}${value}`
}

export function serializeSearchQuery(tokens: readonly SearchToken[]): string {
  return tokens.map(serializeSearchToken).join(" ")
}

function findSearchFilterKey(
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

export function committableDraftTokens(
  draft: string,
  parseQuery: (query: string) => SearchToken[],
): SearchToken[] {
  return parseQuery(draft.trim()).filter((token) => token.type !== "filter" || token.value !== "")
}

export function valueTokenOf(
  suggestion: Extract<SearchSuggestion, { readonly kind: "value" }>,
): Extract<SearchToken, { readonly type: "filter" }> {
  return {
    type: "filter",
    key: suggestion.filterKey.key,
    value: suggestion.value,
    negated: suggestion.negated,
  }
}

export function searchSuggestionKey(suggestion: SearchSuggestion): string {
  if (suggestion.kind === "recent") return `recent:${suggestion.query}`
  if (suggestion.kind === "key") return `key:${suggestion.filterKey.key}`
  return `value:${suggestion.filterKey.key}:${suggestion.value}`
}

export function searchSuggestionLabel(suggestion: SearchSuggestion): string {
  if (suggestion.kind === "recent") return suggestion.query
  if (suggestion.kind === "key") return suggestion.filterKey.label ?? suggestion.filterKey.key
  return `${suggestion.filterKey.key}:${suggestion.label}`
}

export function tokenKeysOf(tokens: readonly SearchToken[]): readonly string[] {
  const counts = new Map<string, number>()
  return tokens.map((token) => {
    const serialized = serializeSearchToken(token)
    const occurrence = counts.get(serialized) ?? 0
    counts.set(serialized, occurrence + 1)
    return `${serialized}:${occurrence}`
  })
}

function keyMatches(filterKey: SearchFilterKeyOption, query: string): boolean {
  const wanted = query.toLowerCase()
  return (
    filterKey.key.toLowerCase().includes(wanted) ||
    (filterKey.label?.toLowerCase().includes(wanted) ?? false)
  )
}

function toValueSuggestion(
  filterKey: SearchFilterKeyOption,
  option: SearchFilterValueOption,
  negated: boolean,
): SearchSuggestion {
  return {
    kind: "value",
    filterKey,
    value: option.value,
    label: option.label ?? option.value,
    description: option.description,
    count: option.count,
    negated,
  }
}

export function getDraftContext(
  draft: string,
  sections: readonly SearchFilterKeySection[],
): DraftContext {
  const trimmed = draft.trim()
  const negated = trimmed.startsWith("!")
  const body = negated ? trimmed.slice(1) : trimmed
  if (/\s/u.test(body)) return { kind: "none" }
  const colonIndex = body.indexOf(":")
  if (colonIndex >= 0) {
    const filterKey = findSearchFilterKey(sections, body.slice(0, colonIndex))
    if (filterKey) {
      const rawValue = body.slice(colonIndex + 1)
      return {
        kind: "values",
        filterKey,
        valuePart: rawValue.startsWith('"') ? rawValue.slice(1) : rawValue,
        negated,
      }
    }
    return { kind: "keys", query: body.slice(0, colonIndex) }
  }
  return { kind: "keys", query: body }
}

function getSuggestions(
  draft: string,
  sections: readonly SearchFilterKeySection[],
  asyncValues?: readonly SearchFilterValueOption[],
): SuggestionGroup[] {
  const context = getDraftContext(draft, sections)
  if (context.kind === "none") return []
  if (context.kind === "values") {
    const { filterKey, valuePart, negated } = context
    if (filterKey.getValues) {
      const items = (asyncValues ?? []).map((option) =>
        toValueSuggestion(filterKey, option, negated),
      )
      return items.length > 0 ? [{ items }] : []
    }
    if (filterKey.values) {
      const wanted = valuePart.toLowerCase()
      const items = filterKey.values
        .filter(
          (option) =>
            option.value.toLowerCase().includes(wanted) ||
            (option.label?.toLowerCase().includes(wanted) ?? false),
        )
        .toSorted(
          (first, second) =>
            Number(second.value.toLowerCase() === wanted) -
            Number(first.value.toLowerCase() === wanted),
        )
        .map((option) => toValueSuggestion(filterKey, option, negated))
      return items.length > 0 ? [{ items }] : []
    }
    return []
  }
  return sections
    .map<SuggestionGroup>((section) => ({
      label: section.label,
      items: section.keys
        .filter((filterKey) => keyMatches(filterKey, context.query))
        .map<SearchSuggestion>((filterKey) => ({ kind: "key", filterKey })),
    }))
    .filter((group) => group.items.length > 0)
}

export function buildSuggestionGroups({
  focused,
  suggestionDraft,
  filterKeySections,
  asyncValues,
  draft,
  tokens,
  recentQueries,
  recentLabel,
}: {
  readonly focused: boolean
  readonly suggestionDraft: string
  readonly filterKeySections: readonly SearchFilterKeySection[]
  readonly asyncValues?: readonly SearchFilterValueOption[] | undefined
  readonly draft: string
  readonly tokens: readonly SearchToken[]
  readonly recentQueries?: readonly string[] | undefined
  readonly recentLabel?: string | undefined
}): readonly SuggestionGroup[] {
  if (!focused) return []
  const base = getSuggestions(suggestionDraft, filterKeySections, asyncValues)
  if (draft.trim() !== "" || tokens.length > 0 || !recentQueries || recentQueries.length === 0) {
    return base
  }
  return [
    {
      label: recentLabel,
      items: recentQueries.map<SearchSuggestion>((query) => ({ kind: "recent", query })),
    },
    ...base,
  ]
}

export interface SearchTabEntry {
  readonly id: string
  readonly label: string
}

export function resolveTabs({
  filterKeySections,
  hasRecents,
  recentTabLabel,
  allTabLabel,
  selectedTab,
}: {
  readonly filterKeySections: readonly SearchFilterKeySection[]
  readonly hasRecents: boolean
  readonly recentTabLabel: string
  readonly allTabLabel: string
  readonly selectedTab: string | null
}): { readonly tabs: readonly SearchTabEntry[]; readonly activeTab: string } {
  const sectionTabs = filterKeySections.map<SearchTabEntry>((section, index) => ({
    id: `section-${index}`,
    label: section.label ?? section.keys.map((item) => item.key).join(", "),
  }))
  const tabs: SearchTabEntry[] = [
    ...(hasRecents ? [{ id: "recent", label: recentTabLabel }] : []),
    { id: "all", label: allTabLabel },
    ...sectionTabs,
  ]
  const preferredTab = selectedTab ?? (hasRecents ? "recent" : "all")
  const activeTab = tabs.some((entry) => entry.id === preferredTab)
    ? preferredTab
    : (tabs[0]?.id ?? "all")
  return { tabs, activeTab }
}

function dedupeFilterKeys(
  sections: readonly SearchFilterKeySection[],
): readonly SearchFilterKeyOption[] {
  const seen = new Map<string, SearchFilterKeyOption>()
  for (const section of sections) {
    for (const filterKey of section.keys) {
      if (!seen.has(filterKey.key)) seen.set(filterKey.key, filterKey)
    }
  }
  return [...seen.values()].toSorted((first, second) => first.key.localeCompare(second.key))
}

export function resolveBrowseItems(
  activeTab: string,
  filterKeySections: readonly SearchFilterKeySection[],
  usableRecents: readonly string[],
): readonly SearchSuggestion[] {
  if (activeTab === "recent") {
    return usableRecents.map((query) => ({ kind: "recent", query }))
  }
  const keys =
    activeTab === "all"
      ? dedupeFilterKeys(filterKeySections)
      : (filterKeySections[Number(activeTab.split("-")[1])]?.keys ?? [])
  return keys.map((filterKey) => ({ kind: "key", filterKey }))
}
