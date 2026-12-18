import { IconClock } from "@sentry/icons/clock"
import { IconClose } from "@sentry/icons/close"
import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSearch } from "@sentry/icons/search"
import { IconSeer } from "@sentry/icons/seer"
import { useMachine } from "@xstate/react"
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
  serializeSearchQuery,
  serializeSearchToken,
  type SearchFilterKeyOption,
  type SearchFilterKeySection,
  type SearchFilterValueOption,
  type SearchToken,
} from "./query.ts"
import {
  committableDraftTokens,
  searchBarMachine,
  valueTokenOf,
  type SearchSuggestion,
} from "./search-bar.machine.ts"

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
  tokenError?: (token: SearchToken) => string
}

interface SuggestionGroup {
  label?: string | undefined
  items: SearchSuggestion[]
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
  const negated = trimmed.startsWith("!")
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
      const items = (asyncValues ?? []).map<SearchSuggestion>((option) => ({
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
        .map<SearchSuggestion>((option) => ({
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
        .map<SearchSuggestion>((filterKey) => ({ kind: "key", filterKey })),
    }))
    .filter((group) => group.items.length > 0)
}

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []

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

type BrowsingKeyEvent =
  | { readonly type: "ARROW_DOWN"; readonly count: number }
  | { readonly type: "ARROW_UP"; readonly count: number }
  | {
      readonly type: "MOVE_TAB"
      readonly direction: -1 | 1
      readonly tabIds: readonly string[]
      readonly activeTab: string
    }
  | { readonly type: "ESCAPE" }
  | { readonly type: "SELECT_SUGGESTION"; readonly suggestion: SearchSuggestion }

function handleBrowsingKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: {
    readonly browseItemsCount: number
    readonly tabIds: readonly string[]
    readonly activeTab: string
    readonly browseActive: SearchSuggestion | undefined
    readonly send: (action: BrowsingKeyEvent) => void
  },
): boolean {
  if (event.key === "ArrowDown" && context.browseItemsCount > 0) {
    event.preventDefault()
    context.send({ type: "ARROW_DOWN", count: context.browseItemsCount })
    return true
  }
  if (event.key === "ArrowUp" && context.browseItemsCount > 0) {
    event.preventDefault()
    context.send({ type: "ARROW_UP", count: context.browseItemsCount })
    return true
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault()
    context.send({
      type: "MOVE_TAB",
      direction: event.key === "ArrowRight" ? 1 : -1,
      tabIds: context.tabIds,
      activeTab: context.activeTab,
    })
    return true
  }
  if (event.key === "Escape") {
    event.preventDefault()
    context.send({ type: "ESCAPE" })
    return true
  }
  if (event.key === "Enter") {
    event.preventDefault()
    if (context.browseActive)
      context.send({ type: "SELECT_SUGGESTION", suggestion: context.browseActive })
    return true
  }
  return false
}

function SearchTokenError({ message }: { readonly message: string | undefined }) {
  if (message === undefined) return null
  return (
    <p
      role="alert"
      data-slot="search-bar-error"
      className="mt-1 text-xs leading-4 text-destructive"
    >
      {message}
    </p>
  )
}

function tokenErrorMessage(token: SearchToken, labels: SearchBarLabels): string | undefined {
  if (token.invalid === undefined) return undefined
  return labels.tokenError?.(token) ?? token.invalid.reason
}

function firstTokenErrorMessage(
  tokens: readonly SearchToken[],
  labels: SearchBarLabels,
): string | undefined {
  for (const token of tokens) {
    const message = tokenErrorMessage(token, labels)
    if (message !== undefined) return message
  }
  return undefined
}

const operatorAction = (
  index: number,
  open: boolean,
):
  | BrowsingKeyEvent
  | { readonly type: "OPEN_OPERATOR"; readonly index: number }
  | { readonly type: "CLOSE_OPERATOR" } =>
  open ? { type: "OPEN_OPERATOR", index } : { type: "CLOSE_OPERATOR" }

const editTokenAction = (
  tokenType: SearchToken["type"],
  index: number,
  value: string,
):
  | { readonly type: "BEGIN_EDIT_TOKEN"; readonly index: number; readonly value: string }
  | { readonly type: "EDIT_TEXT_TOKEN"; readonly index: number; readonly value: string } =>
  tokenType === "filter"
    ? { type: "BEGIN_EDIT_TOKEN", index, value }
    : { type: "EDIT_TEXT_TOKEN", index, value }

function TokenRemoveButton({
  label,
  onRemove,
}: {
  readonly label: string
  readonly onRemove: () => void
}) {
  return (
    <button
      type="button"
      data-slot="search-bar-token-remove"
      aria-label={label}
      className="inline-flex h-5.5 flex-none cursor-pointer items-center justify-center rounded-r-2xs border-0 bg-transparent pr-1.5 pl-1 text-inherit hover:bg-hover"
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      onClick={onRemove}
    >
      <IconClose aria-hidden="true" className="size-2.5" />
    </button>
  )
}

function TokenChip({
  tokenKey,
  tokenType,
  invalid,
  errorMessage,
  children,
}: {
  readonly tokenKey: string | undefined
  readonly tokenType: SearchToken["type"]
  readonly invalid: boolean
  readonly errorMessage: string | undefined
  readonly children: React.ReactNode
}) {
  return (
    <span
      key={tokenKey}
      data-slot="search-bar-token"
      data-type={tokenType}
      data-invalid={invalid || undefined}
      aria-invalid={invalid || undefined}
      title={errorMessage}
      className="inline-flex h-6 max-w-full min-w-0 items-center gap-0 rounded-sm border border-surface-raised bg-transparent p-0 text-body leading-4 whitespace-nowrap text-muted-foreground"
    >
      {children}
    </span>
  )
}

function FilterTokenKey({
  token,
  operatorOpen,
  labels,
  onOperatorOpenChange,
  onSetOperator,
}: {
  readonly token: Extract<SearchToken, { readonly type: "filter" }>
  readonly operatorOpen: boolean
  readonly labels: SearchBarLabels
  readonly onOperatorOpenChange: (open: boolean) => void
  readonly onSetOperator: (negated: boolean) => void
}) {
  return (
    <Popover open={operatorOpen} onOpenChange={onOperatorOpenChange}>
      <PopoverTrigger
        data-slot="search-bar-token-key"
        render={
          <button
            type="button"
            aria-label={labels.editKey?.(token) ?? token.key}
            className="h-5.5 cursor-pointer overflow-hidden rounded-l-2xs border-0 bg-transparent pr-0.5 pl-1 text-body leading-4 text-ellipsis text-foreground hover:bg-hover"
          />
        }
      >
        {token.negated ? "!" : ""}
        {token.key}:{token.operator ?? ""}
      </PopoverTrigger>
      <PopoverContent data-slot="search-bar-operator" align="start">
        <Button
          variant="ghost"
          aria-pressed={!token.negated}
          onClick={() => {
            onSetOperator(false)
          }}
        >
          {labels.equals ?? "="}
        </Button>
        <Button
          variant="ghost"
          aria-pressed={token.negated}
          onClick={() => {
            onSetOperator(true)
          }}
        >
          {labels.doesNotEqual ?? "≠"}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

function FilterTokenValue({
  token,
  editing,
  draft,
  open,
  panelId,
  clampedIndex,
  active,
  labels,
  onBeginEditValue,
  onDraftChange,
  onEditKeyDown,
  onEditCompositionEnd,
  onEditBlur,
}: {
  readonly token: Extract<SearchToken, { readonly type: "filter" }>
  readonly editing: boolean
  readonly draft: string
  readonly open: boolean
  readonly panelId: string
  readonly clampedIndex: number
  readonly active: SearchSuggestion | undefined
  readonly labels: SearchBarLabels
  readonly onBeginEditValue: (value: string) => void
  readonly onDraftChange: (value: string) => void
  readonly onEditKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly onEditCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly onEditBlur: () => void
}) {
  if (editing) {
    return (
      <input
        data-slot="search-bar-token-input"
        role="combobox"
        aria-label={labels.editValue?.(token)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && active ? `${panelId}-option-${clampedIndex}` : undefined}
        value={draft}
        size={Math.max(3, draft.length + 1)}
        className="h-5.5 max-w-full min-w-9 overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-accent-foreground outline-1 outline-ring"
        onFocus={(event) => {
          event.currentTarget.select()
        }}
        onChange={(event) => {
          onDraftChange(event.target.value)
        }}
        onCompositionEnd={onEditCompositionEnd}
        onKeyDown={onEditKeyDown}
        onBlur={onEditBlur}
      />
    )
  }
  return (
    <button
      type="button"
      data-slot="search-bar-token-value"
      aria-label={labels.editValue?.(token)}
      className="h-5.5 cursor-pointer overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-accent-foreground hover:bg-hover"
      onClick={() => {
        onBeginEditValue(token.value)
      }}
    >
      {token.value}
    </button>
  )
}

function FilterTokenEditor({
  token,
  tokenKey,
  editing,
  operatorOpen,
  draft,
  open,
  panelId,
  clampedIndex,
  active,
  labels,
  onOperatorOpenChange,
  onSetOperator,
  onBeginEditValue,
  onDraftChange,
  onEditKeyDown,
  onEditCompositionEnd,
  onEditBlur,
  onRemove,
}: {
  readonly token: Extract<SearchToken, { readonly type: "filter" }>
  readonly tokenKey: string | undefined
  readonly editing: boolean
  readonly operatorOpen: boolean
  readonly draft: string
  readonly open: boolean
  readonly panelId: string
  readonly clampedIndex: number
  readonly active: SearchSuggestion | undefined
  readonly labels: SearchBarLabels
  readonly onOperatorOpenChange: (open: boolean) => void
  readonly onSetOperator: (negated: boolean) => void
  readonly onBeginEditValue: (value: string) => void
  readonly onDraftChange: (value: string) => void
  readonly onEditKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly onEditCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly onEditBlur: () => void
  readonly onRemove: () => void
}) {
  const errorMessage = tokenErrorMessage(token, labels)
  return (
    <TokenChip
      tokenKey={tokenKey}
      tokenType="filter"
      invalid={errorMessage !== undefined}
      errorMessage={errorMessage}
    >
      <FilterTokenKey
        token={token}
        operatorOpen={operatorOpen}
        labels={labels}
        onOperatorOpenChange={onOperatorOpenChange}
        onSetOperator={onSetOperator}
      />
      <FilterTokenValue
        token={token}
        editing={editing}
        draft={draft}
        open={open}
        panelId={panelId}
        clampedIndex={clampedIndex}
        active={active}
        labels={labels}
        onBeginEditValue={onBeginEditValue}
        onDraftChange={onDraftChange}
        onEditKeyDown={onEditKeyDown}
        onEditCompositionEnd={onEditCompositionEnd}
        onEditBlur={onEditBlur}
      />
      <TokenRemoveButton label={labels.removeToken(token)} onRemove={onRemove} />
    </TokenChip>
  )
}

function SearchTokenEditor({
  token,
  tokenKey,
  index,
  editing,
  operatorOpen,
  draft,
  open,
  panelId,
  clampedIndex,
  active,
  labels,
  onOperatorOpenChange,
  onSetOperator,
  onBeginEditValue,
  onDraftChange,
  onEditKeyDown,
  onEditCompositionEnd,
  onEditBlur,
  onRemoveToken,
}: {
  readonly token: SearchToken
  readonly tokenKey: string | undefined
  readonly index: number
  readonly editing: boolean
  readonly operatorOpen: boolean
  readonly draft: string
  readonly open: boolean
  readonly panelId: string
  readonly clampedIndex: number
  readonly active: SearchSuggestion | undefined
  readonly labels: SearchBarLabels
  readonly onOperatorOpenChange: (index: number, open: boolean) => void
  readonly onSetOperator: (index: number, negated: boolean) => void
  readonly onBeginEditValue: (index: number, value: string) => void
  readonly onDraftChange: (value: string) => void
  readonly onEditKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly onEditCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly onEditBlur: () => void
  readonly onRemoveToken: (index: number) => void
}) {
  if (token.type === "raw") {
    const errorMessage = tokenErrorMessage(token, labels)
    return (
      <TokenChip
        tokenKey={tokenKey}
        tokenType="raw"
        invalid={errorMessage !== undefined}
        errorMessage={errorMessage}
      >
        <span
          data-slot="search-bar-token-value"
          className="h-5.5 overflow-hidden px-1.5 text-body leading-4 text-ellipsis"
        >
          {token.value}
        </span>
        <TokenRemoveButton
          label={labels.removeToken(token)}
          onRemove={() => {
            onRemoveToken(index)
          }}
        />
      </TokenChip>
    )
  }
  if (token.type === "filter") {
    return (
      <FilterTokenEditor
        token={token}
        tokenKey={tokenKey}
        editing={editing}
        operatorOpen={operatorOpen}
        draft={draft}
        open={open}
        panelId={panelId}
        clampedIndex={clampedIndex}
        active={active}
        labels={labels}
        onOperatorOpenChange={(next) => {
          onOperatorOpenChange(index, next)
        }}
        onSetOperator={(negated) => {
          onSetOperator(index, negated)
        }}
        onBeginEditValue={(next) => {
          onBeginEditValue(index, next)
        }}
        onDraftChange={onDraftChange}
        onEditKeyDown={onEditKeyDown}
        onEditCompositionEnd={onEditCompositionEnd}
        onEditBlur={onEditBlur}
        onRemove={() => {
          onRemoveToken(index)
        }}
      />
    )
  }
  const errorMessage = tokenErrorMessage(token, labels)
  return (
    <TokenChip
      tokenKey={tokenKey}
      tokenType="text"
      invalid={errorMessage !== undefined}
      errorMessage={errorMessage}
    >
      <button
        type="button"
        data-slot="search-bar-token-value"
        className="h-5.5 cursor-pointer overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-foreground hover:bg-hover"
        onClick={() => {
          onBeginEditValue(index, token.value)
        }}
      >
        {token.value}
      </button>
      <TokenRemoveButton
        label={labels.removeToken(token)}
        onRemove={() => {
          onRemoveToken(index)
        }}
      />
    </TokenChip>
  )
}

function buildSuggestionGroups({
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
  readonly asyncValues: readonly SearchFilterValueOption[] | undefined
  readonly draft: string
  readonly tokens: readonly SearchToken[]
  readonly recentQueries: readonly string[] | undefined
  readonly recentLabel: string | undefined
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

function tokenKeysOf(tokens: readonly SearchToken[]): readonly string[] {
  const counts = new Map<string, number>()
  return tokens.map((token) => {
    const serialized = serializeSearchToken(token)
    const occurrence = counts.get(serialized) ?? 0
    counts.set(serialized, occurrence + 1)
    return `${serialized}:${occurrence}`
  })
}

function resolveTabs({
  filterKeySections,
  hasRecents,
  labels,
  recentLabel,
  tabTouched,
  tab,
}: {
  readonly filterKeySections: readonly SearchFilterKeySection[]
  readonly hasRecents: boolean
  readonly labels: SearchBarLabels
  readonly recentLabel: string | undefined
  readonly tabTouched: boolean
  readonly tab: string
}) {
  const sectionTabs = filterKeySections.map((section, index) => ({
    id: `section-${index}`,
    label: section.label ?? section.keys.map((item) => item.key).join(", "),
  }))
  const tabs = [
    ...(hasRecents ? [{ id: "recent", label: labels.recentTab ?? recentLabel ?? "" }] : []),
    { id: "all", label: labels.allTab ?? "" },
    ...sectionTabs,
  ]
  const preferredTab = tabTouched ? tab : hasRecents ? "recent" : "all"
  const activeTab = tabs.some((entry) => entry.id === preferredTab)
    ? preferredTab
    : (tabs[0]?.id ?? "all")
  return { tabs, activeTab }
}

export function SearchBar({
  value,
  onChange,
  parseQuery,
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
  parseQuery: (query: string) => SearchToken[]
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

  const tokens = React.useMemo(() => parseQuery(value), [parseQuery, value])
  const tokenKeys = React.useMemo(() => tokenKeysOf(tokens), [tokens])
  const currentQuery = React.useMemo(() => serializeSearchQuery(tokens), [tokens])
  const usableRecents = React.useMemo(
    () => (recentQueries ?? []).filter((query) => query !== currentQuery),
    [currentQuery, recentQueries],
  )
  const hasRecents = usableRecents.length > 0

  function commitTokens(nextTokens: readonly SearchToken[]) {
    onChange(serializeSearchQuery(nextTokens))
  }

  function replaceTokenAt(index: number, nextToken: SearchToken) {
    const nextTokens = tokens.map((token, itemIndex) => (itemIndex === index ? nextToken : token))
    commitTokens(nextTokens)
    onSubmitQuery?.(serializeSearchQuery(nextTokens))
  }

  const [snapshot, send, actorRef] = useMachine(
    searchBarMachine.provide({
      actions: {
        onClearTokens: () => {
          commitTokens([])
        },
        onCommitDraft: ({ context }) => {
          const parsed = committableDraftTokens(context.draft, parseQuery)
          if (parsed.length === 0) return
          const nextTokens = [...tokens, ...parsed]
          commitTokens(nextTokens)
          if (nextTokens.length > 0) onSubmitQuery?.(serializeSearchQuery(nextTokens))
        },
        onCommitEditingToken: ({ context }) => {
          const index = context.editingIndex
          if (index === null) return
          const target = tokens[index]
          const trimmed = context.draft.trim()
          if (target !== undefined && trimmed !== "") {
            replaceTokenAt(index, { ...target, value: trimmed })
          }
        },
        onSelectRecent: ({ event }) => {
          if (event.type === "SELECT_SUGGESTION" && event.suggestion.kind === "recent") {
            onChange(event.suggestion.query)
          }
        },
        onAppendValueSuggestion: ({ event }) => {
          if (event.type !== "SELECT_SUGGESTION" || event.suggestion.kind !== "value") return
          const nextTokens = [...tokens, valueTokenOf(event.suggestion)]
          commitTokens(nextTokens)
          onSubmitQuery?.(serializeSearchQuery(nextTokens))
        },
        onReplaceValueSuggestion: ({ context, event }) => {
          if (
            context.editingIndex === null ||
            event.type !== "SELECT_SUGGESTION" ||
            event.suggestion.kind !== "value"
          ) {
            return
          }
          replaceTokenAt(context.editingIndex, valueTokenOf(event.suggestion))
        },
        onRemoveToken: ({ event }) => {
          if (event.type !== "REMOVE_TOKEN" && event.type !== "EDIT_TEXT_TOKEN") return
          commitTokens(tokens.filter((_, tokenIndex) => tokenIndex !== event.index))
        },
        onRemoveLastToken: () => {
          if (tokens.length === 0) return
          commitTokens(tokens.slice(0, -1))
        },
        onSetOperator: ({ event }) => {
          if (event.type !== "SET_OPERATOR") return
          commitTokens(
            tokens.map((item, itemIndex) =>
              itemIndex === event.index && item.type === "filter"
                ? { ...item, negated: event.negated }
                : item,
            ),
          )
        },
      },
    }),
    { input: { initialTab: hasRecents ? "recent" : "all", parseDraft: parseQuery } },
  )

  const { draft, editingIndex, operatorIndex, activeIndex, tab, tabTouched, asyncResult } =
    snapshot.context
  const focused = snapshot.matches({ interaction: "focused" })
  const browsing = snapshot.matches({ interaction: { focused: "browsing" } })
  const dismissed = snapshot.matches({ interaction: { focused: "dismissed" } })

  React.useEffect(() => {
    const subscription = actorRef.on("FOCUS_INPUT", () => {
      inputRef.current?.focus()
    })
    return () => {
      subscription.unsubscribe()
    }
  }, [actorRef])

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
  const asyncValuePart = draftContext.kind === "values" ? draftContext.valuePart : ""
  const asyncContextKey =
    draftContext.kind === "values" && asyncGetter !== undefined
      ? `${draftContext.filterKey.key}:${asyncValuePart}`
      : undefined
  const asyncValues =
    asyncContextKey !== undefined && asyncResult?.contextKey === asyncContextKey
      ? asyncResult.values
      : undefined
  const asyncLoading = focused && asyncContextKey !== undefined && asyncValues === undefined

  React.useEffect(() => {
    if (!focused || asyncContextKey === undefined || asyncGetter === undefined) {
      send({ type: "SYNC_ASYNC_QUERY", query: null })
      return
    }
    send({
      type: "SYNC_ASYNC_QUERY",
      query: {
        contextKey: asyncContextKey,
        valuePart: asyncValuePart,
        getValues: asyncGetter,
      },
    })
  }, [asyncContextKey, asyncGetter, asyncValuePart, focused, send])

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
      suggestionDraft,
      draft,
      filterKeySections,
      focused,
      recentLabel,
      recentQueries,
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
        labels,
        recentLabel,
        tabTouched,
        tab,
      }),
    [filterKeySections, hasRecents, labels, recentLabel, tabTouched, tab],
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

  const lastCompositionEndAt = React.useRef<number | null>(null)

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
        send,
      })
    ) {
      return
    }
    if (event.key === "ArrowDown" && open && flat.length > 0) {
      event.preventDefault()
      send({ type: "ARROW_DOWN", count: flat.length })
    } else if (event.key === "ArrowUp" && open && flat.length > 0) {
      event.preventDefault()
      send({ type: "ARROW_UP", count: flat.length })
    } else if (event.key === "Escape" && (open || editingIndex !== null)) {
      event.preventDefault()
      send({ type: "ESCAPE" })
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (open && active) {
        send({ type: "SELECT_SUGGESTION", suggestion: active })
      } else {
        send({ type: "COMMIT_DRAFT" })
      }
    } else if (
      event.key === "Backspace" &&
      draft === "" &&
      tokens.length > 0 &&
      editingIndex === null
    ) {
      event.preventDefault()
      send({ type: "BACKSPACE_EMPTY" })
    }
  }

  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((offset, entry) => offset + entry.items.length, 0),
  )
  const firstInvalid = firstTokenErrorMessage(tokens, labels)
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
          : tokens.map((token, index) => (
              <SearchTokenEditor
                key={tokenKeys[index]}
                token={token}
                tokenKey={tokenKeys[index]}
                index={index}
                editing={editingIndex === index}
                operatorOpen={operatorIndex === index}
                draft={draft}
                open={open}
                panelId={panelId}
                clampedIndex={clampedIndex}
                active={active}
                labels={labels}
                onOperatorOpenChange={(target, next) => {
                  send(operatorAction(target, next))
                }}
                onSetOperator={(target, negated) => {
                  send({ type: "SET_OPERATOR", index: target, negated })
                }}
                onBeginEditValue={(target, initialValue) => {
                  send(editTokenAction(token.type, target, initialValue))
                }}
                onDraftChange={(next) => {
                  send({ type: "CHANGE_DRAFT", value: next })
                }}
                onEditKeyDown={handleKeyDown}
                onEditCompositionEnd={handleCompositionEnd}
                onEditBlur={() => {
                  send({ type: "BLUR" })
                }}
                onRemoveToken={(target) => {
                  send({ type: "REMOVE_TOKEN", index: target })
                }}
              />
            ))}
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
            send({ type: "CHANGE_DRAFT", value: event.target.value })
          }}
          onCompositionEnd={handleCompositionEnd}
          onKeyDown={handleKeyDown}
          onClick={() => {
            send({ type: "CLICK_INPUT" })
          }}
          onFocus={() => {
            send({ type: "FOCUS_INPUT" })
          }}
          onBlur={() => {
            send({ type: "BLUR" })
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
              send({ type: "CLEAR_ALL" })
            }}
          >
            <IconClose aria-hidden="true" />
          </InputGroupButton>
        ) : null}
      </InputGroup>
      <SearchTokenError message={firstInvalid} />
      {browsing ? (
        <div
          id={panelId}
          data-slot="search-bar-panel"
          data-browse=""
          aria-label={ariaLabel}
          className="absolute inset-x-0 z-50 grid w-auto overflow-hidden rounded-b-lg border border-border bg-overlay p-0 shadow-popup"
        >
          {tokens.length > 0 ? (
            <div
              data-slot="search-bar-preview"
              className="flex flex-wrap gap-0.5 bg-surface px-2.5 py-2"
            >
              {tokens.map((token, index) =>
                token.type === "filter" ? (
                  <button
                    key={tokenKeys[index]}
                    type="button"
                    data-slot="search-bar-preview-token"
                    className="inline-flex h-5.5 cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-body leading-4 whitespace-nowrap text-foreground"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      send({
                        type: "PICK_PREVIEW_TOKEN",
                        key: token.key,
                        negated: token.negated,
                      })
                    }}
                  >
                    <span
                      data-slot="search-bar-preview-key"
                      className="inline-flex h-5.5 items-center rounded-l-md bg-background px-1.5 text-body leading-4"
                    >
                      {token.negated ? "!" : ""}
                      {token.key}
                    </span>
                    <span
                      data-slot="search-bar-preview-value"
                      className="inline-flex h-5.5 items-center rounded-r-md bg-background px-1.5 text-body leading-4 text-accent-foreground"
                    >
                      {token.value}
                    </span>
                  </button>
                ) : (
                  <span
                    key={index}
                    data-slot="search-bar-preview-token"
                    data-type="text"
                    className="inline-flex h-5.5 cursor-default items-center rounded-md bg-background px-1.5 text-body leading-4 whitespace-nowrap text-foreground"
                  >
                    {token.value}
                  </span>
                ),
              )}
            </div>
          ) : null}
          <div
            role="tablist"
            data-slot="search-bar-tabs"
            aria-label={ariaLabel}
            className="flex flex-wrap gap-0.5 px-1.5 py-1"
          >
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={entry.id === activeTab}
                data-active={entry.id === activeTab || undefined}
                className="h-6 cursor-pointer rounded-sm border-0 bg-transparent px-3 text-caption font-normal leading-4 whitespace-nowrap text-muted-foreground hover:bg-hover hover:text-foreground aria-selected:bg-accent-muted aria-selected:font-medium aria-selected:text-accent-foreground"
                onMouseDown={(event) => {
                  event.preventDefault()
                  if (entry.id !== activeTab) {
                    send({ type: "SELECT_TAB", tab: entry.id })
                  } else {
                    inputRef.current?.focus()
                  }
                }}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div
            data-slot="search-bar-browser"
            data-details={activeTab === "recent" ? undefined : true}
            className="grid min-h-0 overflow-hidden"
          >
            <div
              tabIndex={0}
              role="listbox"
              data-slot="search-bar-key-list"
              aria-label={tabs.find((entry) => entry.id === activeTab)?.label}
              className="overflow-y-auto pt-1 pb-2"
              onMouseLeave={() => {
                send({ type: "LEAVE_LIST" })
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
                    className="mx-1.5 flex h-9 cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-body leading-4 text-foreground"
                    onMouseEnter={() => {
                      send({ type: "HOVER_ITEM", index })
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      send({ type: "SELECT_SUGGESTION", suggestion: item })
                    }}
                  >
                    {item.kind === "recent" ? (
                      <span
                        data-slot="search-bar-recent-query"
                        className="flex items-center gap-0.5 overflow-hidden"
                      >
                        {parseQuery(item.query).map((token, tokenIndex) =>
                          token.type === "filter" ? (
                            <span
                              key={tokenIndex}
                              data-slot="search-bar-recent-token"
                              className="inline-flex h-5.5 flex-none items-center rounded-sm bg-background px-1.5 text-body leading-4 text-foreground"
                            >
                              <span>
                                {token.negated ? "!" : ""}
                                {token.key}
                              </span>
                              <span
                                data-slot="search-bar-preview-value"
                                className="inline-flex h-5.5 items-center rounded-r-md bg-background px-1.5 text-body leading-4 text-accent-foreground"
                              >
                                {token.value}
                              </span>
                            </span>
                          ) : (
                            <span
                              key={tokenIndex}
                              data-slot="search-bar-recent-token"
                              className="inline-flex h-5.5 flex-none items-center rounded-sm bg-background px-1.5 text-body leading-4 text-foreground"
                            >
                              {token.value}
                            </span>
                          ),
                        )}
                      </span>
                    ) : (
                      <>
                        <span data-slot="search-bar-key-label" className="min-w-0 truncate">
                          {item.filterKey.label ?? item.filterKey.key}
                        </span>
                        <span
                          data-slot="search-bar-key-type"
                          data-type={item.filterKey.type ?? "string"}
                          className={cn(
                            "flex-none text-body leading-4",
                            item.filterKey.type === "date"
                              ? "text-destructive"
                              : "text-accent-foreground",
                          )}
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
              <div
                data-slot="search-bar-details"
                className="min-h-45 overflow-y-auto border-l border-surface-raised px-3.5 py-2.5"
              >
                {detailKey === undefined ? (
                  <div
                    data-slot="search-bar-details-empty"
                    className="flex h-full flex-col items-center justify-center gap-1.5 p-4 text-center text-body leading-normal text-muted-foreground"
                  >
                    <p className="max-w-58">{labels.noFilterSelected}</p>
                    <p className="max-w-58">{labels.filterDetailsHint}</p>
                  </div>
                ) : (
                  <div data-slot="search-bar-detail" className="flex flex-col gap-0.5">
                    <div
                      data-slot="search-bar-detail-heading"
                      className="flex flex-col gap-0.5 font-medium"
                    >
                      <span>{detailKey.label ?? detailKey.key}</span>
                      <span
                        data-slot="search-bar-key-type"
                        data-type={detailKey.type}
                        className={cn(
                          "flex-none text-body leading-4",
                          detailKey.type === "date" ? "text-destructive" : "text-accent-foreground",
                        )}
                      >
                        {detailKey.type ?? "string"}
                      </span>
                    </div>
                    {detailKey.description !== undefined && detailKey.description !== "" ? (
                      <>
                        <span
                          data-slot="search-bar-detail-label"
                          className="mt-2 leading-4 text-muted-foreground"
                        >
                          {labels.description}
                        </span>
                        <p
                          data-slot="search-bar-detail-text"
                          className="text-body leading-normal text-foreground"
                        >
                          {detailKey.description}
                        </p>
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>
          {onAskAI === undefined && onFeedback === undefined ? null : (
            <div
              data-slot="search-bar-footer"
              className="flex items-center justify-between gap-2 border-t border-border-secondary px-2.5 py-2"
            >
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
        <div
          id={panelId}
          role="listbox"
          data-slot="search-bar-panel"
          aria-label={ariaLabel}
          className="absolute left-0 z-50 w-max min-w-50 overflow-y-auto rounded-lg border border-border bg-overlay p-1 shadow-popup"
        >
          {groups.map((group, groupIndex) => (
            <div key={group.label ?? groupIndex} role="group" aria-label={group.label}>
              {group.label !== undefined && group.label !== "" && draft === "" ? (
                <div
                  data-slot="search-bar-section"
                  className="px-1 pt-1 pb-0.5 text-micro font-medium text-muted-foreground"
                >
                  {group.label}
                </div>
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
                    className="relative flex cursor-pointer flex-col gap-px rounded-md p-1.5"
                    onMouseEnter={() => {
                      send({ type: "HOVER_ITEM", index: itemIndex })
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      send({ type: "SELECT_SUGGESTION", suggestion })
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
                          className={cn(
                            "flex-none text-body leading-4",
                            suggestion.filterKey.type === "date"
                              ? "text-destructive"
                              : "text-accent-foreground",
                          )}
                        >
                          {suggestion.filterKey.type ?? "string"}
                        </span>
                      </>
                    ) : (
                      <>
                        <span data-slot="search-bar-option-label">
                          <span data-slot="search-bar-option-key" className="text-muted-foreground">
                            {suggestion.filterKey.key}:
                          </span>
                          {suggestion.label}
                        </span>
                        {suggestion.description !== undefined && suggestion.description !== "" ? (
                          <span
                            data-slot="search-bar-option-description"
                            className="text-caption leading-normal text-muted-foreground"
                          >
                            {suggestion.description}
                          </span>
                        ) : null}
                        {suggestion.count !== undefined ? (
                          <span
                            data-slot="search-bar-option-count"
                            className="absolute top-1.5 right-1.5 text-micro text-muted-foreground tabular-nums"
                          >
                            {suggestion.count}
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {asyncLoading && flat.length === 0 ? (
            <div
              data-slot="search-bar-loading"
              className="flex items-center gap-1.5 p-1.5 text-caption text-muted-foreground"
            >
              <Spinner />
              {labels.loading}
            </div>
          ) : null}
          {onAskAI === undefined ? null : (
            <div
              data-slot="search-bar-footer"
              className="flex items-center justify-between gap-2 border-t border-border-secondary px-2.5 py-2"
            >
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
