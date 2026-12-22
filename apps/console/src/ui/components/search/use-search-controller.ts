import * as React from "react"

import { useCompositionGuard } from "@/hooks/use-composition-guard.ts"

import { handleSearchBarKeyDown } from "./keyboard.ts"
import {
  buildSuggestionGroups,
  committableDraftTokens,
  getDraftContext,
  resolveActiveDescendantId,
  resolveBrowseItems,
  resolveTabs,
  serializeSearchQuery,
  tokenKeysOf,
  valueTokenOf,
  type SearchFilterKeyOption,
  type SearchFilterKeySection,
  type SearchSuggestion,
  type SearchTabEntry,
  type SearchToken,
  type SuggestionGroup,
} from "./query.ts"
import {
  activeIndexOf,
  initialSearchBarSnapshot,
  transitionSearchBar,
  type SearchBarEvent,
} from "./state.ts"
import { useAsyncSearchValues } from "./use-async-values.ts"

export interface SearchControllerOptions {
  readonly panelId: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly parseQuery: (query: string) => SearchToken[]
  readonly scopeKey?: string | undefined
  readonly filterKeySections: readonly SearchFilterKeySection[]
  readonly recentQueries?: readonly string[] | undefined
  readonly onSubmitQuery?: ((query: string) => void) | undefined
  readonly recentLabel: string
  readonly recentTabLabel: string
  readonly allTabLabel: string
}

export interface SearchController {
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly tokens: readonly SearchToken[]
  readonly tokenKeys: readonly string[]
  readonly draft: string
  readonly browsing: boolean
  readonly open: boolean
  readonly panelOpen: boolean
  readonly editingIndex: number | null
  readonly operatorIndex: number | null
  readonly groups: readonly SuggestionGroup[]
  readonly clampedIndex: number
  readonly active: SearchSuggestion | undefined
  readonly asyncLoading: boolean
  readonly tabs: readonly SearchTabEntry[]
  readonly activeTab: string
  readonly browseItems: readonly SearchSuggestion[]
  readonly browseIndex: number
  readonly detailKey: SearchFilterKeyOption | undefined
  readonly activeDescendantId: string | undefined
  readonly dispatch: React.Dispatch<SearchBarEvent>
  readonly focusInput: () => void
  readonly onCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly handleKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly handleSelectSuggestion: (suggestion: SearchSuggestion) => void
  readonly handleBeginEditToken: (
    index: number,
    tokenType: SearchToken["type"],
    initialValue: string,
  ) => void
  readonly handleRemoveToken: (index: number) => void
  readonly handleSetOperator: (target: number, negated: boolean) => void
  readonly handleEditBlur: () => void
  readonly handleInputBlur: () => void
  readonly handleClearAll: () => void
}

export function useSearchController({
  panelId,
  value,
  onChange,
  parseQuery,
  scopeKey,
  filterKeySections,
  recentQueries,
  onSubmitQuery,
  recentLabel,
  recentTabLabel,
  allTabLabel,
}: SearchControllerOptions): SearchController {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const { onCompositionEnd, isComposingEvent } = useCompositionGuard()
  const [snapshot, dispatch] = React.useReducer(
    transitionSearchBar,
    undefined,
    initialSearchBarSnapshot,
  )

  const tokens = React.useMemo(() => parseQuery(value), [parseQuery, value])
  const tokenKeys = React.useMemo(() => tokenKeysOf(tokens), [tokens])
  const currentQuery = React.useMemo(() => serializeSearchQuery(tokens), [tokens])
  const usableRecents = React.useMemo(
    () => (recentQueries ?? []).filter((query) => query !== currentQuery),
    [currentQuery, recentQueries],
  )
  const hasRecents = usableRecents.length > 0

  const { draft, tab } = snapshot.context
  const focused = snapshot.hasTag("focused")
  const browsing = snapshot.matches("browsing")
  const dismissed = snapshot.matches("dismissed")
  const editingIndex = snapshot.matches("editingToken") ? snapshot.context.tokenIndex : null
  const operatorIndex = snapshot.matches("operator") ? snapshot.context.tokenIndex : null
  const activeIndex = activeIndexOf(snapshot)

  const editingToken = editingIndex === null ? undefined : tokens[editingIndex]
  const suggestionDraft =
    editingToken?.type === "filter"
      ? `${editingToken.negated ? "!" : ""}${editingToken.key}:${draft}`
      : draft
  const draftContext = React.useMemo(
    () => getDraftContext(suggestionDraft, filterKeySections),
    [suggestionDraft, filterKeySections],
  )
  const { asyncValues, asyncLoading } = useAsyncSearchValues(draftContext, focused, scopeKey ?? "")

  const groups = React.useMemo(
    () =>
      buildSuggestionGroups({
        focused,
        suggestionDraft,
        filterKeySections,
        asyncValues,
        draft,
        tokens,
        recentQueries,
        recentLabel,
      }),
    [
      asyncValues,
      draft,
      filterKeySections,
      focused,
      recentLabel,
      recentQueries,
      suggestionDraft,
      tokens,
    ],
  )
  const flat = React.useMemo(() => groups.flatMap((group) => group.items), [groups])
  const open = focused && !dismissed && (flat.length > 0 || asyncLoading)
  const clampedIndex = Math.min(activeIndex, Math.max(flat.length - 1, 0))
  const active = flat[clampedIndex]

  const { tabs, activeTab } = React.useMemo(
    () =>
      resolveTabs({
        filterKeySections,
        hasRecents,
        recentTabLabel,
        allTabLabel,
        selectedTab: tab,
      }),
    [allTabLabel, filterKeySections, hasRecents, recentTabLabel, tab],
  )

  const browseItems = React.useMemo(
    () => resolveBrowseItems(activeTab, filterKeySections, usableRecents),
    [activeTab, filterKeySections, usableRecents],
  )

  const browseIndex =
    activeIndex < 0 ? -1 : Math.min(activeIndex, Math.max(browseItems.length - 1, 0))
  const browseActive = browseIndex < 0 ? undefined : browseItems[browseIndex]
  const detailKey =
    activeTab === "recent" || browseActive?.kind !== "key" ? undefined : browseActive.filterKey

  React.useEffect(() => {
    if (!open && !browsing) return
    document
      .getElementById(`${panelId}-option-${browsing ? `browse-${browseIndex}` : clampedIndex}`)
      ?.scrollIntoView({ block: "nearest" })
  }, [browseIndex, browsing, clampedIndex, open, panelId])

  function focusInput() {
    inputRef.current?.focus()
  }

  function commitTokens(nextTokens: readonly SearchToken[]) {
    onChange(serializeSearchQuery(nextTokens))
  }

  function replaceTokenAt(index: number, nextToken: SearchToken) {
    const nextTokens = tokens.map((token, itemIndex) => (itemIndex === index ? nextToken : token))
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
  }

  function commitCurrentDraft(): boolean {
    const parsed = committableDraftTokens(draft, parseQuery)
    if (parsed.length === 0) return false
    const nextTokens = [...tokens, ...parsed]
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
    return true
  }

  function commitEditingToken() {
    if (editingIndex === null) return
    const target = tokens[editingIndex]
    const trimmed = draft.trim()
    if (target !== undefined && trimmed !== "") {
      replaceTokenAt(editingIndex, { ...target, value: trimmed })
    }
    dispatch({ type: "FINISH_EDIT_TOKEN" })
  }

  function handleSelectSuggestion(suggestion: SearchSuggestion) {
    if (suggestion.kind === "recent") {
      onChange(suggestion.query)
      dispatch({ type: "FINISH_DRAFT" })
      focusInput()
      return
    }
    if (suggestion.kind === "key") {
      dispatch({ type: "APPLY_KEY_SUGGESTION", key: suggestion.filterKey.key })
      focusInput()
      return
    }
    if (editingIndex !== null) {
      replaceTokenAt(editingIndex, valueTokenOf(suggestion))
      dispatch({ type: "FINISH_EDIT_TOKEN" })
      return
    }
    const nextTokens = [...tokens, valueTokenOf(suggestion)]
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
    dispatch({ type: "FINISH_DRAFT" })
    focusInput()
  }

  function handleBeginEditToken(
    index: number,
    tokenType: SearchToken["type"],
    initialValue: string,
  ) {
    if (tokenType === "filter") {
      if (editingIndex === null) {
        commitCurrentDraft()
      }
      dispatch({ type: "BEGIN_EDIT_TOKEN", index, value: initialValue })
      return
    }
    commitTokens(tokens.filter((_, tokenIndex) => tokenIndex !== index))
    dispatch({ type: "EDIT_TEXT_TOKEN", value: initialValue })
    focusInput()
  }

  function handleRemoveToken(index: number) {
    commitTokens(tokens.filter((_, tokenIndex) => tokenIndex !== index))
    if (operatorIndex === index) {
      dispatch({ type: "CLOSE_OPERATOR" })
    } else if (editingIndex === index) {
      dispatch({ type: "FINISH_EDIT_TOKEN" })
    }
  }

  function handleSetOperator(target: number, negated: boolean) {
    commitTokens(
      tokens.map((item, itemIndex) =>
        itemIndex === target && item.type === "filter" ? { ...item, negated } : item,
      ),
    )
    dispatch({ type: "CLOSE_OPERATOR" })
  }

  function handleInputBlur() {
    const committed = editingIndex === null ? commitCurrentDraft() : false
    dispatch({ type: "BLUR", clearDraft: committed })
  }

  function handleClearAll() {
    commitTokens([])
    dispatch({ type: "CLEAR_ALL" })
    focusInput()
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (isComposingEvent(event)) return
    handleSearchBarKeyDown(event, {
      browsing,
      browseItemsCount: browseItems.length,
      tabIds: tabs.map((entry) => entry.id),
      activeTab,
      browseActive,
      open,
      flatLength: flat.length,
      active,
      editingIndex,
      draft,
      tokens,
      dispatch,
      onSelectSuggestion: handleSelectSuggestion,
      onCommitEditingToken: commitEditingToken,
      onCommitCurrentDraft: commitCurrentDraft,
      onRemoveLastToken: () => {
        commitTokens(tokens.slice(0, -1))
      },
    })
  }

  const panelOpen = browsing || open
  const activeDescendantId = resolveActiveDescendantId({
    panelId,
    browsing,
    open,
    browseIndex,
    browseActive,
    clampedIndex,
    active,
  })

  return {
    inputRef,
    tokens,
    tokenKeys,
    draft,
    browsing,
    open,
    panelOpen,
    editingIndex,
    operatorIndex,
    groups,
    clampedIndex,
    active,
    asyncLoading,
    tabs,
    activeTab,
    browseItems,
    browseIndex,
    detailKey,
    activeDescendantId,
    dispatch,
    focusInput,
    onCompositionEnd,
    handleKeyDown,
    handleSelectSuggestion,
    handleBeginEditToken,
    handleRemoveToken,
    handleSetOperator,
    handleEditBlur: commitEditingToken,
    handleInputBlur,
    handleClearAll,
  }
}
