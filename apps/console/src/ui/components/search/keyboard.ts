import type * as React from "react"

import type { SearchSuggestion, SearchToken } from "./query.ts"
import type { SearchBarEvent } from "./state.ts"

export interface SearchBarKeyDownContext {
  readonly browsing: boolean
  readonly browseItemsCount: number
  readonly tabIds: readonly string[]
  readonly activeTab: string
  readonly browseActive: SearchSuggestion | undefined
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
}

function handleBrowsingKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: Pick<
    SearchBarKeyDownContext,
    "browseItemsCount" | "tabIds" | "activeTab" | "browseActive" | "dispatch" | "onSelectSuggestion"
  >,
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

function handleSuggestKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: Pick<
    SearchBarKeyDownContext,
    | "open"
    | "flatLength"
    | "active"
    | "editingIndex"
    | "draft"
    | "tokens"
    | "dispatch"
    | "onSelectSuggestion"
    | "onCommitEditingToken"
    | "onCommitCurrentDraft"
    | "onRemoveLastToken"
  >,
): void {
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

export function handleSearchBarKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  context: SearchBarKeyDownContext,
): void {
  if (context.browsing && handleBrowsingKeyDown(event, context)) {
    return
  }
  handleSuggestKeyDown(event, context)
}
