import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { skipToken, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import * as React from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"

import { SearchBrowsePanel } from "./browse-panel.tsx"
import {
  buildSuggestionGroups,
  committableDraftTokens,
  getDraftContext,
  resolveTabs,
  serializeSearchQuery,
  tokenKeysOf,
  valueTokenOf,
  type SearchFilterKeySection,
  type SearchSuggestion,
  type SearchToken,
} from "./query.ts"
import {
  INITIAL_SEARCH_BAR_STATE,
  isSearchBarFocused,
  searchBarReducer,
  type SearchBarAction,
} from "./state.ts"
import { SearchSuggestPanel } from "./suggest-panel.tsx"
import { firstTokenErrorMessage, SearchTokenEditor, type SearchBarLabels } from "./token-chip.tsx"

export type { SearchBarLabels } from "./token-chip.tsx"

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []
const ASYNC_DEBOUNCE_MS = 200
const ASYNC_STALE_TIME_MS = 30_000

function isRecentCompositionEnter(
  event: React.KeyboardEvent<HTMLInputElement>,
  lastCompositionEndAt: number | null,
): boolean {
  return (
    event.key === "Enter" &&
    lastCompositionEndAt !== null &&
    Math.abs(event.timeStamp - lastCompositionEndAt) < 50
  )
}

function useDebouncedAsyncQuery(
  key: string | undefined,
  value: string,
): { readonly key: string | undefined; readonly value: string } {
  const [debounced, setDebounced] = React.useState({ key, value })

  React.useEffect(() => {
    if (key === undefined || value === "") return undefined
    const timer = window.setTimeout(() => {
      setDebounced({ key, value })
    }, ASYNC_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [key, value])

  if (key === undefined || value === "") return { key, value }
  return debounced.key === key ? debounced : { key, value: "" }
}

function handleBrowsingKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: {
    readonly browseItemsCount: number
    readonly tabIds: readonly string[]
    readonly activeTab: string
    readonly browseActive: SearchSuggestion | undefined
    readonly dispatch: React.Dispatch<SearchBarAction>
    readonly onSelectSuggestion: (suggestion: SearchSuggestion) => void
  },
): boolean {
  if (event.key === "ArrowDown" && context.browseItemsCount > 0) {
    event.preventDefault()
    context.dispatch({ type: "ARROW_DOWN", count: context.browseItemsCount })
    return true
  }
  if (event.key === "ArrowUp" && context.browseItemsCount > 0) {
    event.preventDefault()
    context.dispatch({ type: "ARROW_UP", count: context.browseItemsCount })
    return true
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault()
    context.dispatch({
      type: "MOVE_TAB",
      direction: event.key === "ArrowRight" ? 1 : -1,
      tabIds: context.tabIds,
      activeTab: context.activeTab,
    })
    return true
  }
  if (event.key === "Escape") {
    event.preventDefault()
    context.dispatch({ type: "ESCAPE" })
    return true
  }
  if (event.key === "Enter") {
    event.preventDefault()
    if (context.browseActive !== undefined) {
      context.onSelectSuggestion(context.browseActive)
    }
    return true
  }
  return false
}

export function SearchBar({
  value,
  onChange,
  parseQuery,
  scopeKey,
  filterKeySections = NO_FILTER_KEY_SECTIONS,
  recentQueries,
  recentLabel,
  onSubmitQuery,
  footer,
  labels,
  placeholder,
  ariaLabel,
  id,
  className,
}: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly parseQuery: (query: string) => SearchToken[]
  readonly scopeKey?: string
  readonly filterKeySections?: readonly SearchFilterKeySection[]
  readonly recentQueries?: readonly string[]
  readonly recentLabel?: string
  readonly onSubmitQuery?: (query: string) => void
  readonly footer?: React.ReactNode
  readonly labels: SearchBarLabels
  readonly placeholder?: string
  readonly ariaLabel: string
  readonly id?: string
  readonly className?: string
}) {
  const inputId = React.useId()
  const panelId = `${inputId}-panel`
  const inputRef = React.useRef<HTMLInputElement>(null)
  const lastCompositionEndAt = React.useRef<number | null>(null)
  const [state, dispatch] = React.useReducer(searchBarReducer, INITIAL_SEARCH_BAR_STATE)

  const tokens = React.useMemo(() => parseQuery(value), [parseQuery, value])
  const tokenKeys = React.useMemo(() => tokenKeysOf(tokens), [tokens])
  const currentQuery = React.useMemo(() => serializeSearchQuery(tokens), [tokens])
  const usableRecents = React.useMemo(
    () => (recentQueries ?? []).filter((query) => query !== currentQuery),
    [currentQuery, recentQueries],
  )
  const hasRecents = usableRecents.length > 0

  const { mode, draft, tab } = state
  const focused = isSearchBarFocused(mode)
  const browsing = mode.kind === "browsing"
  const dismissed = mode.kind === "dismissed"
  const editingIndex = mode.kind === "editingToken" ? mode.index : null
  const operatorIndex = mode.kind === "operator" ? mode.index : null
  const activeIndex =
    mode.kind === "browsing" || mode.kind === "suggesting" || mode.kind === "editingToken"
      ? mode.activeIndex
      : 0

  const editingToken = editingIndex === null ? undefined : tokens[editingIndex]
  const suggestionDraft =
    editingToken?.type === "filter"
      ? `${editingToken.negated ? "!" : ""}${editingToken.key}:${draft}`
      : draft
  const draftContext = React.useMemo(
    () => getDraftContext(suggestionDraft, filterKeySections),
    [suggestionDraft, filterKeySections],
  )

  const asyncGetter = draftContext.kind === "values" ? draftContext.filterKey.getValues : undefined
  const asyncKey =
    draftContext.kind === "values" && asyncGetter !== undefined
      ? draftContext.filterKey.key
      : undefined
  const asyncValuePart = draftContext.kind === "values" ? draftContext.valuePart : ""
  const debouncedAsync = useDebouncedAsyncQuery(asyncKey, asyncValuePart)
  const scope = scopeKey ?? ""

  const asyncQuery = useQuery({
    queryKey: ["search-bar-values", scope, asyncKey ?? "", debouncedAsync.value] as const,
    queryFn:
      asyncGetter !== undefined
        ? ({ signal }) => asyncGetter(debouncedAsync.value, signal)
        : skipToken,
    enabled: focused && asyncGetter !== undefined && debouncedAsync.key === asyncKey,
    staleTime: ASYNC_STALE_TIME_MS,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === scope && previousQuery.queryKey[2] === (asyncKey ?? "")
        ? previousData
        : undefined,
  })

  const asyncValues = asyncKey === undefined ? undefined : asyncQuery.data
  const asyncPending =
    focused &&
    asyncKey !== undefined &&
    (debouncedAsync.value !== asyncValuePart || asyncQuery.isFetching || asyncQuery.isPending)
  const asyncLoading = asyncPending && (asyncValues === undefined || asyncValues.length === 0)

  const groups = React.useMemo(
    () =>
      buildSuggestionGroups({
        focused,
        suggestionDraft,
        filterKeySections,
        ...(asyncValues === undefined ? {} : { asyncValues }),
        draft,
        tokens,
        ...(recentQueries === undefined ? {} : { recentQueries }),
        ...(recentLabel === undefined ? {} : { recentLabel }),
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
        recentTabLabel: labels.recentTab ?? recentLabel ?? "",
        allTabLabel: labels.allTab ?? "",
        selectedTab: tab,
      }),
    [filterKeySections, hasRecents, labels.allTab, labels.recentTab, recentLabel, tab],
  )

  const browseItems = React.useMemo<readonly SearchSuggestion[]>(() => {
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

  function handleCompositionEnd(event: React.CompositionEvent<HTMLInputElement>) {
    lastCompositionEndAt.current = event.timeStamp
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (isRecentCompositionEnter(event, lastCompositionEndAt.current)) return
    if (
      browsing &&
      handleBrowsingKeyDown(event, {
        browseItemsCount: browseItems.length,
        tabIds: tabs.map((entry) => entry.id),
        activeTab,
        browseActive,
        dispatch,
        onSelectSuggestion: handleSelectSuggestion,
      })
    ) {
      return
    }
    if (event.key === "ArrowDown" && open && flat.length > 0) {
      event.preventDefault()
      dispatch({ type: "ARROW_DOWN", count: flat.length })
    } else if (event.key === "ArrowUp" && open && flat.length > 0) {
      event.preventDefault()
      dispatch({ type: "ARROW_UP", count: flat.length })
    } else if (event.key === "Escape" && (open || editingIndex !== null)) {
      event.preventDefault()
      dispatch({ type: "ESCAPE" })
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (open && active !== undefined) {
        handleSelectSuggestion(active)
      } else if (editingIndex !== null) {
        commitEditingToken()
      } else if (commitCurrentDraft()) {
        dispatch({ type: "FINISH_DRAFT" })
      }
    } else if (
      event.key === "Backspace" &&
      draft === "" &&
      tokens.length > 0 &&
      editingIndex === null
    ) {
      event.preventDefault()
      commitTokens(tokens.slice(0, -1))
    }
  }

  const panelOpen = browsing || open
  const activeDescendantId = browsing
    ? browseActive !== undefined
      ? `${panelId}-option-browse-${browseIndex}`
      : undefined
    : open && active !== undefined
      ? `${panelId}-option-${clampedIndex}`
      : undefined
  const firstInvalid = firstTokenErrorMessage(tokens, labels)

  return (
    <div
      data-slot="search-bar"
      data-browse={browsing || undefined}
      className={cn("relative min-w-0", className)}
    >
      <InputGroup
        onClick={(event) => {
          if (event.target === event.currentTarget) focusInput()
        }}
      >
        <InputGroupAddon>
          <IconSearch aria-hidden="true" className="size-3.5 shrink-0" />
        </InputGroupAddon>
        {browsing
          ? null
          : tokens.map((token, index) => (
              <SearchTokenEditor
                key={tokenKeys[index]}
                token={token}
                index={index}
                editing={editingIndex === index}
                operatorOpen={operatorIndex === index}
                draft={draft}
                open={open}
                panelId={panelId}
                clampedIndex={clampedIndex}
                {...(active === undefined ? {} : { active })}
                labels={labels}
                onOperatorOpenChange={(target, next) => {
                  dispatch(
                    next ? { type: "OPEN_OPERATOR", index: target } : { type: "CLOSE_OPERATOR" },
                  )
                }}
                onSetOperator={(target, negated) => {
                  commitTokens(
                    tokens.map((item, itemIndex) =>
                      itemIndex === target && item.type === "filter" ? { ...item, negated } : item,
                    ),
                  )
                  dispatch({ type: "CLOSE_OPERATOR" })
                }}
                onBeginEditValue={(target, initialValue) => {
                  handleBeginEditToken(target, token.type, initialValue)
                }}
                onDraftChange={(next) => {
                  dispatch({ type: "CHANGE_DRAFT", value: next })
                }}
                onEditKeyDown={handleKeyDown}
                onEditCompositionEnd={handleCompositionEnd}
                onEditBlur={commitEditingToken}
                onRemoveToken={handleRemoveToken}
              />
            ))}
        <InputGroupInput
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={panelOpen}
          aria-controls={panelOpen ? panelId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          autoComplete="off"
          placeholder={browsing || tokens.length > 0 ? undefined : placeholder}
          value={editingIndex === null ? draft : ""}
          className="min-w-32 flex-1"
          onChange={(event) => {
            dispatch({ type: "CHANGE_DRAFT", value: event.target.value })
          }}
          onCompositionEnd={handleCompositionEnd}
          onKeyDown={handleKeyDown}
          onClick={() => {
            dispatch({ type: "CLICK_INPUT" })
          }}
          onFocus={() => {
            dispatch({ type: "FOCUS_INPUT" })
          }}
          onBlur={() => {
            const committed = editingIndex === null ? commitCurrentDraft() : false
            dispatch({ type: "BLUR", clearDraft: committed })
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
              dispatch({ type: "CLEAR_ALL" })
              focusInput()
            }}
          >
            <IconClose aria-hidden="true" />
          </InputGroupButton>
        ) : null}
      </InputGroup>
      {firstInvalid === undefined ? null : (
        <p
          role="alert"
          data-slot="search-bar-error"
          className="mt-1 text-xs leading-4 text-destructive"
        >
          {firstInvalid}
        </p>
      )}
      {browsing ? (
        <SearchBrowsePanel
          panelId={panelId}
          ariaLabel={ariaLabel}
          tokens={tokens}
          tokenKeys={tokenKeys}
          tabs={tabs}
          activeTab={activeTab}
          browseItems={browseItems}
          browseIndex={browseIndex}
          {...(detailKey === undefined ? {} : { detailKey })}
          parseQuery={parseQuery}
          labels={labels}
          {...(footer === undefined ? {} : { footer })}
          onPickPreviewToken={(key, negated) => {
            dispatch({ type: "PICK_PREVIEW_TOKEN", key, negated })
            focusInput()
          }}
          onSelectTab={(nextTab) => {
            dispatch({ type: "SELECT_TAB", tab: nextTab })
            focusInput()
          }}
          onFocusInput={focusInput}
          onHoverItem={(index) => {
            dispatch({ type: "HOVER_ITEM", index })
          }}
          onLeaveList={() => {
            dispatch({ type: "LEAVE_LIST" })
          }}
          onSelectSuggestion={handleSelectSuggestion}
        />
      ) : open ? (
        <SearchSuggestPanel
          panelId={panelId}
          ariaLabel={ariaLabel}
          groups={groups}
          draft={draft}
          clampedIndex={clampedIndex}
          asyncLoading={asyncLoading}
          {...(labels.loading === undefined ? {} : { loadingLabel: labels.loading })}
          {...(footer === undefined ? {} : { footer })}
          onHoverItem={(index) => {
            dispatch({ type: "HOVER_ITEM", index })
          }}
          onSelectSuggestion={handleSelectSuggestion}
        />
      ) : null}
    </div>
  )
}
