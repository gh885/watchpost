import type { PaginationState } from "@tanstack/react-table"
import type { Issue } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react"

import { useStoredState } from "#/shared/lib/storage.ts"

const READ_LIMIT = 1000
const EMPTY_READ_IDS: readonly string[] = []
const decodeReadIds = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))
const parseReadIds = (raw: Option.Option<string>): readonly string[] =>
  Option.flatMap(raw, decodeReadIds).pipe(Option.getOrElse(() => EMPTY_READ_IDS))
const serializeReadIds = (ids: readonly string[]): string =>
  JSON.stringify(ids.slice(0, READ_LIMIT))

const PAGE_SIZE = 50
const INITIAL_PAGINATION: PaginationState = { pageIndex: 0, pageSize: PAGE_SIZE }

const CLICK_IGNORE =
  "a,button,input,[role=checkbox],[data-slot=issue-trend-plot],[data-slot=issue-time],[data-slot=issue-count],[role=menu]"

function clampPagination(value: PaginationState, maxPageIndex: number): PaginationState {
  return value.pageIndex > maxPageIndex
    ? { pageIndex: maxPageIndex, pageSize: value.pageSize }
    : value
}

function toggleIssueSelection(options: {
  readonly selected: readonly string[]
  readonly pageIssues: readonly Issue[]
  readonly id: string
  readonly prevId: string | undefined
  readonly checked: boolean
  readonly shift: boolean
}): readonly string[] {
  const index = options.pageIssues.findIndex((row) => row.id === options.id)
  const prev =
    options.prevId === undefined
      ? -1
      : options.pageIssues.findIndex((row) => row.id === options.prevId)
  const ids =
    options.shift && prev >= 0
      ? options.pageIssues
          .slice(Math.min(index, prev), Math.max(index, prev) + 1)
          .map((row) => row.id)
      : [options.id]
  if (options.checked) return [...new Set([...options.selected, ...ids])]
  const idSet = new Set(ids)
  return options.selected.filter((value) => !idSet.has(value))
}

export function shouldIgnoreRowClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  return !(event.target instanceof Element) || event.target.closest(CLICK_IGNORE) !== null
}

export function isSelectionModifierClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  return event.shiftKey || event.ctrlKey || event.metaKey
}

export function useIssueReadState(key: string) {
  const [ids, , updateIds] = useStoredState(key, parseReadIds, serializeReadIds, EMPTY_READ_IDS)
  const read = useMemo(() => new Set(ids), [ids])
  const markRead = useCallback(
    (nextIds: string | readonly string[]) => {
      updateIds((previous) => [
        ...new Set([...(typeof nextIds === "string" ? [nextIds] : nextIds), ...previous]),
      ])
    },
    [updateIds],
  )
  return { read, markRead }
}

export function useKeyedPagination(resetKey: string, itemCount: number) {
  const [state, setState] = useState<{
    readonly key: string
    readonly value: PaginationState
  }>({
    key: resetKey,
    value: INITIAL_PAGINATION,
  })
  const raw = state.key === resetKey ? state.value : INITIAL_PAGINATION
  const maxPageIndex = Math.max(0, Math.ceil(itemCount / raw.pageSize) - 1)
  const pagination = useMemo<PaginationState>(
    () => clampPagination(raw, maxPageIndex),
    [raw, maxPageIndex],
  )
  const onPaginationChange = (
    updater: PaginationState | ((prev: PaginationState) => PaginationState),
  ) => {
    setState((prev) => {
      const current = prev.key === resetKey ? prev.value : INITIAL_PAGINATION
      const clamped = clampPagination(current, maxPageIndex)
      const next = typeof updater === "function" ? updater(clamped) : updater
      return { key: resetKey, value: next }
    })
  }
  return { pagination, onPaginationChange }
}

export function useIssueToggle(
  resetKey: string,
  selected: readonly string[],
  onSelectedChange: (value: readonly string[]) => void,
) {
  const anchor = useRef<{ key: string; id: string | undefined }>({
    key: resetKey,
    id: undefined,
  })
  return (id: string, checked: boolean, shift: boolean, pageIssues: readonly Issue[]) => {
    const prevId = anchor.current.key === resetKey ? anchor.current.id : undefined
    onSelectedChange(toggleIssueSelection({ selected, pageIssues, id, prevId, checked, shift }))
    anchor.current = { key: resetKey, id }
  }
}
