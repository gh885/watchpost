import { IconClock } from "@sentry/icons/clock"
import { IconClose } from "@sentry/icons/close"
import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSearch } from "@sentry/icons/search"
import { IconSeer } from "@sentry/icons/seer"
import { cn } from "cn"
import * as React from "react"

import { Button } from "@/components/ui/button.tsx"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover.tsx"
import { Spinner } from "@/components/ui/spinner.tsx"

import {
  findSearchFilterKey,
  isSearchTokenInvalid,
  parseSearchQuery,
  serializeSearchQuery,
  serializeSearchToken,
  type SearchFilterKeyOption,
  type SearchFilterKeySection,
  type SearchFilterValueOption,
  type SearchToken,
} from "./query.ts"

export interface SearchBarLabels {
  clearAll: string
  loading?: string
  editKey?: (token: SearchToken) => string
  editValue?: (token: SearchToken) => string
  equals?: string
  doesNotEqual?: string
  removeToken: (token: SearchToken) => string
  recentTab?: string
  allTab?: string
  noFilterSelected?: string
  filterDetailsHint?: string
  description?: string
  askAI?: string
  feedback?: string
}

type Suggestion =
  | { kind: "recent"; query: string }
  | { kind: "key"; filterKey: SearchFilterKeyOption }
  | {
      kind: "value"
      filterKey: SearchFilterKeyOption
      value: string
      label: string
      description?: string | undefined
      count?: number | undefined
      negated: boolean
    }

interface SuggestionGroup {
  label?: string | undefined
  items: Suggestion[]
}

function keyMatches(filterKey: SearchFilterKeyOption, query: string): boolean {
  const wanted = query.toLowerCase()
  return (
    filterKey.key.toLowerCase().includes(wanted) ||
    (filterKey.label?.toLowerCase().includes(wanted) ?? false)
  )
}

type DraftContext =
  | { kind: "keys"; query: string }
  | {
      kind: "values"
      filterKey: SearchFilterKeyOption
      valuePart: string
      negated: boolean
    }
  | { kind: "none" }

function getDraftContext(draft: string, sections: readonly SearchFilterKeySection[]): DraftContext {
  const trimmed = draft.trim()
  const negated = trimmed.startsWith("-")
  const body = negated ? trimmed.slice(1) : trimmed
  if (/\s/.test(body)) return { kind: "none" }
  const colonIndex = body.indexOf(":")
  if (colonIndex >= 0) {
    const filterKey = findSearchFilterKey(sections, body.slice(0, colonIndex))
    if (filterKey) {
      return {
        kind: "values",
        filterKey,
        valuePart: body.slice(colonIndex + 1).replace(/^"/, ""),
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
      const items = (asyncValues ?? []).map<Suggestion>((option) => ({
        kind: "value",
        filterKey,
        value: option.value,
        label: option.label ?? option.value,
        description: option.description,
        count: option.count,
        negated,
      }))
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
        .map<Suggestion>((option) => ({
          kind: "value",
          filterKey,
          value: option.value,
          label: option.label ?? option.value,
          description: option.description,
          count: option.count,
          negated,
        }))
      return items.length > 0 ? [{ items }] : []
    }
    return []
  }
  return sections
    .map((section) => ({
      label: section.label,
      items: section.keys
        .filter((filterKey) => keyMatches(filterKey, context.query))
        .map<Suggestion>((filterKey) => ({ kind: "key", filterKey })),
    }))
    .filter((group) => group.items.length > 0)
}

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []

export function SearchBar({
  value,
  onChange,
  filterKeySections = NO_FILTER_KEY_SECTIONS,
  recentQueries,
  recentLabel,
  onSubmitQuery,
  onAskAI,
  onFeedback,
  labels,
  placeholder,
  ariaLabel,
  id,
  className,
}: {
  value: string
  onChange: (value: string) => void
  filterKeySections?: readonly SearchFilterKeySection[] | undefined
  recentQueries?: readonly string[] | undefined
  recentLabel?: string | undefined
  onSubmitQuery?: ((query: string) => void) | undefined
  onAskAI?: (() => void) | undefined
  onFeedback?: (() => void) | undefined
  labels: SearchBarLabels
  placeholder?: string | undefined
  ariaLabel: string
  id?: string | undefined
  className?: string | undefined
}) {
  const inputId = React.useId()
  const panelId = `${inputId}-panel`
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [draft, setDraft] = React.useState("")
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null)
  const [operatorIndex, setOperatorIndex] = React.useState<number | null>(null)
  const [focused, setFocused] = React.useState(false)
  const [dismissed, setDismissed] = React.useState(false)
  const [activeIndex, setActiveIndex] = React.useState(0)
  const [asyncState, setAsyncState] = React.useState<{
    contextKey: string
    values: readonly SearchFilterValueOption[]
  } | null>(null)
  const asyncCacheRef = React.useRef(new Map<string, readonly SearchFilterValueOption[]>())

  const tokens = React.useMemo(() => parseSearchQuery(value), [value])
  const tokenKeys = React.useMemo(() => {
    const counts = new Map<string, number>()
    return tokens.map((token) => {
      const serialized = serializeSearchToken(token)
      const occurrence = counts.get(serialized) ?? 0
      counts.set(serialized, occurrence + 1)
      return `${serialized}:${occurrence}`
    })
  }, [tokens])
  const editingToken = editingIndex === null ? undefined : tokens[editingIndex]
  const suggestionDraft =
    editingToken?.type === "filter"
      ? `${editingToken.negated ? "-" : ""}${editingToken.key}:${draft}`
      : draft
  const draftContext = React.useMemo(
    () => getDraftContext(suggestionDraft, filterKeySections),
    [suggestionDraft, filterKeySections],
  )
  const asyncContextKey =
    draftContext.kind === "values" && draftContext.filterKey.getValues
      ? `${draftContext.filterKey.key}:${draftContext.valuePart}`
      : undefined
  const asyncValues =
    asyncContextKey !== undefined && asyncState?.contextKey === asyncContextKey
      ? asyncState.values
      : undefined
  const asyncLoading = focused && asyncContextKey !== undefined && asyncValues === undefined
  const groups = React.useMemo(() => {
    if (!focused) return []
    const base = getSuggestions(suggestionDraft, filterKeySections, asyncValues)
    if (draft.trim() !== "" || tokens.length > 0 || !recentQueries || recentQueries.length === 0) {
      return base
    }
    return [
      {
        label: recentLabel,
        items: recentQueries.map<Suggestion>((query) => ({ kind: "recent", query })),
      },
      ...base,
    ]
  }, [
    asyncValues,
    suggestionDraft,
    draft,
    filterKeySections,
    focused,
    recentLabel,
    recentQueries,
    tokens.length,
  ])
  const flat = React.useMemo(() => groups.flatMap((group) => group.items), [groups])
  const open = focused && !dismissed && (flat.length > 0 || asyncLoading)
  const clampedIndex = Math.min(activeIndex, Math.max(flat.length - 1, 0))
  const active = flat[clampedIndex]

  const browsing = focused && !dismissed && draft === "" && editingIndex === null
  const currentQuery = React.useMemo(() => serializeSearchQuery(tokens), [tokens])
  const usableRecents = React.useMemo(
    () => (recentQueries ?? []).filter((query) => query !== currentQuery),
    [currentQuery, recentQueries],
  )
  const hasRecents = usableRecents.length > 0
  const [tab, setTab] = React.useState(hasRecents ? "recent" : "all")
  const [tabTouched, setTabTouched] = React.useState(false)
  const tabs = React.useMemo(() => {
    const sectionTabs = filterKeySections.map((section, index) => ({
      id: `section-${index}`,
      label: section.label ?? section.keys.map((item) => item.key).join(", "),
    }))
    return [
      ...(hasRecents ? [{ id: "recent", label: labels.recentTab ?? recentLabel ?? "" }] : []),
      { id: "all", label: labels.allTab ?? "" },
      ...sectionTabs,
    ]
  }, [filterKeySections, hasRecents, labels.allTab, labels.recentTab, recentLabel])
  const preferredTab = tabTouched ? tab : hasRecents ? "recent" : "all"
  const activeTab = tabs.some((entry) => entry.id === preferredTab)
    ? preferredTab
    : (tabs[0]?.id ?? "all")
  const browseItems = React.useMemo<readonly Suggestion[]>(() => {
    if (activeTab === "recent") {
      return usableRecents.map((query) => ({ kind: "recent", query }))
    }
    const keys =
      activeTab === "all"
        ? filterKeySections
            .flatMap((section) => section.keys)
            .filter(
              (filterKey, index, list) =>
                list.findIndex((entry) => entry.key === filterKey.key) === index,
            )
            .toSorted((first, second) => first.key.localeCompare(second.key))
        : (filterKeySections[Number(activeTab.split("-")[1])]?.keys ?? [])
    return keys.map((filterKey) => ({ kind: "key", filterKey }))
  }, [activeTab, filterKeySections, usableRecents])
  const browseIndex =
    activeIndex < 0 ? -1 : Math.min(activeIndex, Math.max(browseItems.length - 1, 0))
  const browseActive = browseIndex < 0 ? undefined : browseItems[browseIndex]
  const detailKey =
    activeTab === "recent" || browseActive?.kind !== "key" ? undefined : browseActive.filterKey

  React.useEffect(() => {
    if (!focused || draftContext.kind !== "values") return undefined
    const getValues = draftContext.filterKey.getValues
    if (getValues === undefined) return undefined
    const contextKey = `${draftContext.filterKey.key}:${draftContext.valuePart}`
    const valuePart = draftContext.valuePart
    let cancelled = false
    const timer = setTimeout(() => {
      const cached = asyncCacheRef.current.get(contextKey)
      if (cached !== undefined) {
        setAsyncState({ contextKey, values: cached })
        return
      }
      getValues(valuePart)
        .then((values) => {
          asyncCacheRef.current.set(contextKey, values)
          if (!cancelled) setAsyncState({ contextKey, values })
          return values
        })
        .catch(() => {
          asyncCacheRef.current.set(contextKey, [])
          if (!cancelled) setAsyncState({ contextKey, values: [] })
          return []
        })
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [draftContext, focused])

  const [lastBrowsing, setLastBrowsing] = React.useState(browsing)
  if (lastBrowsing !== browsing) {
    setLastBrowsing(browsing)
    if (browsing) setActiveIndex(-1)
  }

  React.useEffect(() => {
    if (!open && !browsing) return
    document
      .getElementById(`${panelId}-option-${browsing ? `browse-${browseIndex}` : clampedIndex}`)
      ?.scrollIntoView({ block: "nearest" })
  }, [browseIndex, browsing, clampedIndex, open, panelId])

  function commitTokens(nextTokens: readonly SearchToken[]) {
    onChange(serializeSearchQuery(nextTokens))
  }

  function finishEdit() {
    setEditingIndex(null)
    setDraft("")
    setDismissed(true)
    setFocused(false)
  }

  function replaceToken(nextToken: SearchToken) {
    const nextTokens = tokens.map((token, index) => (index === editingIndex ? nextToken : token))
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
    finishEdit()
  }

  function commitDraft() {
    if (editingToken !== undefined) {
      if (draft.trim() !== "") replaceToken({ ...editingToken, value: draft.trim() })
      else finishEdit()
      return
    }
    const parsed = parseSearchQuery(draft.trim()).filter(
      (token) => token.type !== "filter" || token.value !== "",
    )
    if (parsed.length === 0) return
    const nextTokens = [...tokens, ...parsed]
    commitTokens(nextTokens)
    if (nextTokens.length > 0) onSubmitQuery?.(serializeSearchQuery(nextTokens))
    setDraft("")
  }

  function selectSuggestion(suggestion: Suggestion) {
    if (suggestion.kind === "recent") {
      onChange(suggestion.query)
      setDraft("")
      setActiveIndex(0)
      inputRef.current?.focus()
      return
    }
    if (suggestion.kind === "key") {
      const negated = draft.trim().startsWith("-")
      setDraft(`${negated ? "-" : ""}${suggestion.filterKey.key}:`)
      setActiveIndex(0)
      setDismissed(false)
      inputRef.current?.focus()
      return
    }
    const nextToken = {
      type: "filter" as const,
      key: suggestion.filterKey.key,
      value: suggestion.value,
      negated: suggestion.negated,
    }
    if (editingIndex !== null) {
      replaceToken(nextToken)
      return
    }
    const nextTokens = [...tokens, nextToken]
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
    setDraft("")
    setActiveIndex(0)
    inputRef.current?.focus()
  }

  function removeToken(index: number) {
    if (editingIndex !== null) finishEdit()
    commitTokens(tokens.filter((_, tokenIndex) => tokenIndex !== index))
  }

  function beginEdit(index: number) {
    if (draft.trim() !== "") commitDraft()
    setEditingIndex(index)
    setDraft(tokens[index]?.value ?? "")
    setActiveIndex(0)
    setFocused(true)
    setDismissed(false)
  }

  function moveTab(direction: 1 | -1) {
    const index = tabs.findIndex((entry) => entry.id === activeTab)
    const next = tabs[(index + direction + tabs.length) % tabs.length]
    if (next === undefined) return
    setTab(next.id)
    setTabTouched(true)
    setActiveIndex(0)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (browsing) {
      if (event.key === "ArrowDown" && browseItems.length > 0) {
        event.preventDefault()
        setActiveIndex((current) => (current + 1) % browseItems.length)
        return
      }
      if (event.key === "ArrowUp" && browseItems.length > 0) {
        event.preventDefault()
        setActiveIndex((current) => (current <= 0 ? browseItems.length - 1 : current - 1))
        return
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault()
        moveTab(event.key === "ArrowRight" ? 1 : -1)
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        setDismissed(true)
        return
      }
      if (event.key === "Enter") {
        event.preventDefault()
        if (browseActive) selectSuggestion(browseActive)
        return
      }
    }
    if (event.key === "ArrowDown" && open && flat.length > 0) {
      event.preventDefault()
      setActiveIndex((current) => (current + 1) % flat.length)
    } else if (event.key === "ArrowUp" && open && flat.length > 0) {
      event.preventDefault()
      setActiveIndex((current) => (current - 1 + flat.length) % flat.length)
    } else if (event.key === "Escape" && (open || editingIndex !== null)) {
      event.preventDefault()
      if (editingIndex !== null) finishEdit()
      setDismissed(true)
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (open && active) {
        selectSuggestion(active)
      } else {
        commitDraft()
      }
    } else if (
      event.key === "Backspace" &&
      draft === "" &&
      tokens.length > 0 &&
      editingIndex === null
    ) {
      event.preventDefault()
      removeToken(tokens.length - 1)
    }
  }

  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((offset, entry) => offset + entry.items.length, 0),
  )
  return (
    <div
      data-slot="search-bar"
      data-browse={browsing || undefined}
      className={cn("relative min-w-0", className)}
    >
      <InputGroup
        onClick={(event) => {
          if (event.target === event.currentTarget) inputRef.current?.focus()
        }}
      >
        <InputGroupAddon>
          <IconSearch aria-hidden="true" className="size-3.5 shrink-0" />
        </InputGroupAddon>
        {browsing
          ? null
          : tokens.map((token, index) => {
              const invalid = isSearchTokenInvalid(token, filterKeySections)
              return (
                <span
                  key={tokenKeys[index]}
                  data-slot="search-bar-token"
                  data-type={token.type}
                  data-invalid={invalid || undefined}
                >
                  {token.type === "filter" ? (
                    <>
                      <Popover
                        open={operatorIndex === index}
                        onOpenChange={(next) => {
                          setOperatorIndex(next ? index : null)
                          if (next) {
                            setFocused(false)
                            setDismissed(true)
                          }
                        }}
                      >
                        <PopoverTrigger
                          data-slot="search-bar-token-key"
                          render={
                            <button
                              type="button"
                              aria-label={labels.editKey?.(token) ?? token.key}
                            />
                          }
                        >
                          {token.negated ? "-" : ""}
                          {token.key}
                        </PopoverTrigger>
                        <PopoverContent data-slot="search-bar-operator" align="start">
                          <Button
                            variant="ghost"
                            aria-pressed={!token.negated}
                            onClick={() => {
                              commitTokens(
                                tokens.map((item, itemIndex) =>
                                  itemIndex === index ? { ...token, negated: false } : item,
                                ),
                              )
                              setOperatorIndex(null)
                            }}
                          >
                            {labels.equals ?? "="}
                          </Button>
                          <Button
                            variant="ghost"
                            aria-pressed={token.negated}
                            onClick={() => {
                              commitTokens(
                                tokens.map((item, itemIndex) =>
                                  itemIndex === index ? { ...token, negated: true } : item,
                                ),
                              )
                              setOperatorIndex(null)
                            }}
                          >
                            {labels.doesNotEqual ?? "≠"}
                          </Button>
                        </PopoverContent>
                      </Popover>
                      {editingIndex === index ? (
                        <input
                          data-slot="search-bar-token-input"
                          role="combobox"
                          aria-label={labels.editValue?.(token)}
                          aria-expanded={open}
                          aria-controls={open ? panelId : undefined}
                          aria-autocomplete="list"
                          aria-activedescendant={
                            open && active ? `${panelId}-option-${clampedIndex}` : undefined
                          }
                          value={draft}
                          size={Math.max(3, draft.length + 1)}
                          onFocus={(event) => {
                            event.currentTarget.select()
                          }}
                          onChange={(event) => {
                            setDraft(event.target.value)
                            setActiveIndex(0)
                            setDismissed(false)
                          }}
                          onKeyDown={handleKeyDown}
                          onBlur={commitDraft}
                        />
                      ) : (
                        <button
                          type="button"
                          data-slot="search-bar-token-value"
                          aria-label={labels.editValue?.(token)}
                          onClick={() => {
                            beginEdit(index)
                          }}
                        >
                          {token.value}
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      data-slot="search-bar-token-value"
                      onClick={() => {
                        commitTokens(tokens.filter((_, tokenIndex) => tokenIndex !== index))
                        setDraft(token.value)
                        inputRef.current?.focus()
                      }}
                    >
                      {token.value}
                    </button>
                  )}
                  <button
                    type="button"
                    data-slot="search-bar-token-remove"
                    aria-label={labels.removeToken(token)}
                    onMouseDown={(event) => {
                      event.preventDefault()
                    }}
                    onClick={() => {
                      removeToken(index)
                    }}
                  >
                    <IconClose aria-hidden="true" />
                  </button>
                </span>
              )
            })}
        <InputGroupInput
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && active ? `${panelId}-option-${clampedIndex}` : undefined}
          autoComplete="off"
          placeholder={browsing || tokens.length > 0 ? undefined : placeholder}
          value={editingIndex === null ? draft : ""}
          className="min-w-32 flex-1"
          onChange={(event) => {
            setDraft(event.target.value)
            setActiveIndex(0)
            setDismissed(false)
          }}
          onKeyDown={handleKeyDown}
          onClick={() => {
            setDismissed(false)
          }}
          onFocus={() => {
            if (editingIndex !== null) {
              setEditingIndex(null)
              setDraft("")
            }
            setFocused(true)
            setDismissed(false)
          }}
          onBlur={() => {
            commitDraft()
            setFocused(false)
          }}
        />
        {tokens.length > 0 || draft !== "" ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={labels.clearAll}
            onMouseDown={(event) => {
              event.preventDefault()
            }}
            onClick={() => {
              commitTokens([])
              setEditingIndex(null)
              setDraft("")
              inputRef.current?.focus()
            }}
          >
            <IconClose aria-hidden="true" />
          </InputGroupButton>
        ) : null}
      </InputGroup>
      {browsing ? (
        <div id={panelId} data-slot="search-bar-panel" data-browse="" aria-label={ariaLabel}>
          {tokens.length > 0 ? (
            <div data-slot="search-bar-preview">
              {tokens.map((token, index) =>
                token.type === "filter" ? (
                  <button
                    key={tokenKeys[index]}
                    type="button"
                    data-slot="search-bar-preview-token"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      setDraft(`${token.negated ? "-" : ""}${token.key}:`)
                      setActiveIndex(0)
                      setDismissed(false)
                      inputRef.current?.focus()
                    }}
                  >
                    <span data-slot="search-bar-preview-key">
                      {token.negated ? "-" : ""}
                      {token.key}
                    </span>
                    <span data-slot="search-bar-preview-value">{token.value}</span>
                  </button>
                ) : (
                  <span key={index} data-slot="search-bar-preview-token" data-type="text">
                    {token.value}
                  </span>
                ),
              )}
            </div>
          ) : null}
          <div role="tablist" data-slot="search-bar-tabs" aria-label={ariaLabel}>
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={entry.id === activeTab}
                data-active={entry.id === activeTab || undefined}
                onMouseDown={(event) => {
                  event.preventDefault()
                  if (entry.id !== activeTab) {
                    setTab(entry.id)
                    setTabTouched(true)
                    setActiveIndex(-1)
                  }
                  inputRef.current?.focus()
                }}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div
            data-slot="search-bar-browser"
            data-details={activeTab === "recent" ? undefined : true}
          >
            <div
              tabIndex={0}
              role="listbox"
              data-slot="search-bar-key-list"
              aria-label={tabs.find((entry) => entry.id === activeTab)?.label}
              onMouseLeave={() => {
                setActiveIndex(-1)
              }}
            >
              {browseItems.map((item, index) => {
                const isActive = index === browseIndex
                return (
                  <div
                    tabIndex={0}
                    key={
                      item.kind === "recent" ? `recent:${item.query}` : `key:${item.filterKey.key}`
                    }
                    id={`${panelId}-option-browse-${index}`}
                    role="option"
                    aria-selected={isActive}
                    data-slot="search-bar-key-row"
                    data-active={isActive || undefined}
                    onMouseEnter={() => {
                      setActiveIndex(index)
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      selectSuggestion(item)
                    }}
                  >
                    {item.kind === "recent" ? (
                      <span data-slot="search-bar-recent-query">
                        {parseSearchQuery(item.query).map((token, tokenIndex) =>
                          token.type === "filter" ? (
                            <span key={tokenIndex} data-slot="search-bar-recent-token">
                              <span>
                                {token.negated ? "-" : ""}
                                {token.key}
                              </span>
                              <span data-slot="search-bar-preview-value">{token.value}</span>
                            </span>
                          ) : (
                            <span key={tokenIndex} data-slot="search-bar-recent-token">
                              {token.value}
                            </span>
                          ),
                        )}
                      </span>
                    ) : (
                      <>
                        <span data-slot="search-bar-key-label">
                          {item.filterKey.label ?? item.filterKey.key}
                        </span>
                        <span
                          data-slot="search-bar-key-type"
                          data-type={item.filterKey.type ?? "string"}
                        >
                          {item.filterKey.type ?? "string"}
                        </span>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
            {activeTab === "recent" ? null : (
              <div data-slot="search-bar-details">
                {detailKey === undefined ? (
                  <div data-slot="search-bar-details-empty">
                    <p>{labels.noFilterSelected}</p>
                    <p>{labels.filterDetailsHint}</p>
                  </div>
                ) : (
                  <div data-slot="search-bar-detail">
                    <div data-slot="search-bar-detail-heading">
                      <span>{detailKey.label ?? detailKey.key}</span>
                      <span data-slot="search-bar-key-type" data-type={detailKey.type}>
                        {detailKey.type ?? "string"}
                      </span>
                    </div>
                    {detailKey.description !== undefined && detailKey.description !== "" ? (
                      <>
                        <span data-slot="search-bar-detail-label">{labels.description}</span>
                        <p data-slot="search-bar-detail-text">{detailKey.description}</p>
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>
          {onAskAI === undefined && onFeedback === undefined ? null : (
            <div data-slot="search-bar-footer">
              {onAskAI === undefined ? null : (
                <Button
                  variant="outline"
                  size="xs"
                  data-slot="search-bar-ask-ai"
                  onMouseDown={(event) => {
                    event.preventDefault()
                  }}
                  onClick={onAskAI}
                >
                  <IconSeer aria-hidden="true" className="size-3 shrink-0" />
                  {labels.askAI}
                </Button>
              )}
              {onFeedback === undefined ? null : (
                <Button
                  variant="outline"
                  size="xs"
                  onMouseDown={(event) => {
                    event.preventDefault()
                  }}
                  onClick={onFeedback}
                >
                  <IconMegaphone aria-hidden="true" className="size-3 shrink-0" />
                  {labels.feedback}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : open ? (
        <div id={panelId} role="listbox" data-slot="search-bar-panel" aria-label={ariaLabel}>
          {groups.map((group, groupIndex) => (
            <div key={group.label ?? groupIndex} role="group" aria-label={group.label}>
              {group.label !== undefined && group.label !== "" && draft === "" ? (
                <div data-slot="search-bar-section">{group.label}</div>
              ) : null}
              {group.items.map((suggestion, localIndex) => {
                const itemIndex = (groupOffsets[groupIndex] ?? 0) + localIndex
                const isActive = itemIndex === clampedIndex
                return (
                  <div
                    tabIndex={0}
                    key={itemIndex}
                    id={`${panelId}-option-${itemIndex}`}
                    role="option"
                    aria-selected={isActive}
                    data-slot="search-bar-option"
                    data-active={isActive || undefined}
                    onMouseEnter={() => {
                      setActiveIndex(itemIndex)
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      selectSuggestion(suggestion)
                    }}
                  >
                    {suggestion.kind === "recent" ? (
                      <span
                        data-slot="search-bar-option-label"
                        className="flex min-w-0 items-center gap-2"
                      >
                        <IconClock aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">{suggestion.query}</span>
                      </span>
                    ) : suggestion.kind === "key" ? (
                      <>
                        <span data-slot="search-bar-option-label">
                          {suggestion.filterKey.label ?? suggestion.filterKey.key}
                        </span>
                        <span
                          data-slot="search-bar-key-type"
                          data-type={suggestion.filterKey.type ?? "string"}
                        >
                          {suggestion.filterKey.type ?? "string"}
                        </span>
                      </>
                    ) : (
                      <>
                        <span data-slot="search-bar-option-label">
                          <span data-slot="search-bar-option-key">{suggestion.filterKey.key}:</span>
                          {suggestion.label}
                        </span>
                        {suggestion.description !== undefined && suggestion.description !== "" ? (
                          <span data-slot="search-bar-option-description">
                            {suggestion.description}
                          </span>
                        ) : null}
                        {suggestion.count !== undefined ? (
                          <span data-slot="search-bar-option-count">{suggestion.count}</span>
                        ) : null}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {asyncLoading && flat.length === 0 ? (
            <div data-slot="search-bar-loading">
              <Spinner />
              {labels.loading}
            </div>
          ) : null}
          {onAskAI === undefined ? null : (
            <div data-slot="search-bar-footer">
              <Button
                variant="outline"
                size="xs"
                data-slot="search-bar-ask-ai"
                onMouseDown={(event) => {
                  event.preventDefault()
                }}
                onClick={onAskAI}
              >
                <IconSeer aria-hidden="true" className="size-3 shrink-0" />
                {labels.askAI}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
