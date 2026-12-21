import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { skipToken, useQuery } from "@tanstack/react-query"
import { cn } from "cn"
import * as React from "react"
import { useTranslation } from "react-i18next"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"
import { useCompositionGuard } from "@/hooks/use-composition-guard.ts"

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
  initialSearchBarSnapshot,
  transitionSearchBar,
  type SearchBarEvent,
  type SearchBarSnapshot,
} from "./state.ts"
import { SearchSuggestPanel } from "./suggest-panel.tsx"
import {
  firstTokenErrorMessage,
  SearchTokenEditor,
  type TokenErrorFormatter,
} from "./token-chip.tsx"

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []
const ASYNC_DEBOUNCE_MS = 200
const ASYNC_STALE_TIME_MS = 30_000

function dedupeFilterKeys(sections: readonly SearchFilterKeySection[]) {
  const seen = new Map<string, SearchFilterKeySection["keys"][number]>()
  for (const section of sections) {
    for (const filterKey of section.keys) {
      if (!seen.has(filterKey.key)) seen.set(filterKey.key, filterKey)
    }
  }
  return [...seen.values()].toSorted((first, second) => first.key.localeCompare(second.key))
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
    readonly dispatch: React.Dispatch<SearchBarEvent>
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

function activeIndexOf(snapshot: SearchBarSnapshot): number {
  if (
    snapshot.matches("browsing") ||
    snapshot.matches("suggesting") ||
    snapshot.matches("editingToken")
  ) {
    return snapshot.context.activeIndex
  }
  return 0
}

function useAsyncSearchValues(
  draftContext: ReturnType<typeof getDraftContext>,
  focused: boolean,
  scope: string,
) {
  const asyncGetter = draftContext.kind === "values" ? draftContext.filterKey.getValues : undefined
  const asyncKey =
    draftContext.kind === "values" && asyncGetter !== undefined
      ? draftContext.filterKey.key
      : undefined
  const asyncValuePart = draftContext.kind === "values" ? draftContext.valuePart : ""
  const debouncedAsync = useDebouncedAsyncQuery(asyncKey, asyncValuePart)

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
  return { asyncValues, asyncLoading }
}

function resolveBrowseItems(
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

function resolveActiveDescendantId(options: {
  readonly panelId: string
  readonly browsing: boolean
  readonly open: boolean
  readonly browseIndex: number
  readonly browseActive: SearchSuggestion | undefined
  readonly clampedIndex: number
  readonly active: SearchSuggestion | undefined
}): string | undefined {
  if (options.browsing) {
    return options.browseActive === undefined
      ? undefined
      : `${options.panelId}-option-browse-${options.browseIndex}`
  }
  if (!options.open || options.active === undefined) return undefined
  return `${options.panelId}-option-${options.clampedIndex}`
}

function handleSuggestKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: {
    readonly open: boolean
    readonly flatLength: number
    readonly active: SearchSuggestion | undefined
    readonly editingIndex: number | null
    readonly draft: string
    readonly tokens: readonly SearchToken[]
    readonly dispatch: React.Dispatch<SearchBarEvent>
    readonly onSelectSuggestion: (suggestion: SearchSuggestion) => void
    readonly onCommitEditingToken: () => void
    readonly onCommitCurrentDraft: () => boolean
    readonly onRemoveLastToken: () => void
  },
) {
  if (event.key === "ArrowDown" && context.open && context.flatLength > 0) {
    event.preventDefault()
    context.dispatch({ type: "ARROW_DOWN", count: context.flatLength })
    return
  }
  if (event.key === "ArrowUp" && context.open && context.flatLength > 0) {
    event.preventDefault()
    context.dispatch({ type: "ARROW_UP", count: context.flatLength })
    return
  }
  if (event.key === "Escape" && (context.open || context.editingIndex !== null)) {
    event.preventDefault()
    context.dispatch({ type: "ESCAPE" })
    return
  }
  if (event.key === "Enter") {
    event.preventDefault()
    if (context.open && context.active !== undefined) {
      context.onSelectSuggestion(context.active)
    } else if (context.editingIndex !== null) {
      context.onCommitEditingToken()
    } else if (context.onCommitCurrentDraft()) {
      context.dispatch({ type: "FINISH_DRAFT" })
    }
    return
  }
  if (
    event.key === "Backspace" &&
    context.draft === "" &&
    context.tokens.length > 0 &&
    context.editingIndex === null
  ) {
    event.preventDefault()
    context.onRemoveLastToken()
  }
}

export function SearchBar({
  value,
  onChange,
  parseQuery,
  scopeKey,
  filterKeySections = NO_FILTER_KEY_SECTIONS,
  recentQueries,
  onSubmitQuery,
  formatTokenError,
  footer,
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
  readonly recentQueries?: readonly string[] | undefined
  readonly onSubmitQuery?: ((query: string) => void) | undefined
  readonly formatTokenError?: TokenErrorFormatter | undefined
  readonly footer?: React.ReactNode | undefined
  readonly placeholder?: string | undefined
  readonly ariaLabel: string
  readonly id?: string
  readonly className?: string
}) {
  const { t } = useTranslation("common")
  const inputId = React.useId()
  const panelId = `${inputId}-panel`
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

  const recentLabel = t("search.recentLabel")
  const recentTabLabel = t("search.recentTab")
  const allTabLabel = t("search.allTab")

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

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (isComposingEvent(event)) return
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
    handleSuggestKeyDown(event, {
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
  const firstInvalid = firstTokenErrorMessage(tokens, formatTokenError)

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
                active={active}
                formatTokenError={formatTokenError}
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
                onEditCompositionEnd={onCompositionEnd}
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
          onCompositionEnd={onCompositionEnd}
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
            aria-label={t("search.clearAll")}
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
          detailKey={detailKey}
          parseQuery={parseQuery}
          footer={footer}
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
          footer={footer}
          onHoverItem={(index) => {
            dispatch({ type: "HOVER_ITEM", index })
          }}
          onSelectSuggestion={handleSelectSuggestion}
        />
      ) : null}
    </div>
  )
}
