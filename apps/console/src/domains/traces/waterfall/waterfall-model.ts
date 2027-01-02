import type { TraceError, TraceSpan } from "@watchpost/contract"
import { Number, Option } from "effect"

import { formatTraceDuration } from "#/domains/traces/format.ts"
import { spanBarColor } from "#/domains/traces/palette.ts"

import {
  errorSeverity,
  highestSeverity,
  type Severity,
  type TraceBounds,
  type TraceLayoutNode,
} from "./layout.ts"
import type { PlacedVital, VitalIndicator } from "./TraceVitals.tsx"

const MAX_ROWS = 24

export type TraceRootRow = {
  readonly kind: "trace"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly childCount: number
  readonly severity: Severity | undefined
}

export type SpanRow = TraceLayoutNode & {
  readonly kind: "span"
  readonly current: boolean
  readonly left: number
  readonly width: number
  readonly barColor: string
  readonly markers: readonly number[]
}

export type ErrorRow = {
  readonly kind: "error"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly error: TraceError
  readonly severity: Severity
  readonly markerLeft: number
}

export type MissingRow = {
  readonly kind: "missing"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly severity: Severity | undefined
  readonly left: number
  readonly width: number
  readonly durationMs: number
}

export type GapRow = {
  readonly kind: "gap"
  readonly key: string
  readonly count: number
}

export type ContentPreviewRow = TraceRootRow | SpanRow | ErrorRow | MissingRow

export type PreviewRow = ContentPreviewRow | GapRow

export type Tick = {
  readonly percent: number
  readonly label: string
}

export type CurrentItem = TraceError | TraceSpan | undefined

const ratioOf = (timestamp: number, bounds: TraceBounds): number =>
  bounds.duration <= 0
    ? 0.5
    : Number.clamp((timestamp - bounds.start) / bounds.duration, { minimum: 0, maximum: 1 })

export const boundsWithVitals = (
  baseBounds: TraceBounds,
  vitalIndicators: readonly VitalIndicator[],
): TraceBounds => {
  let start = baseBounds.start
  let end = baseBounds.start + baseBounds.duration
  for (const vital of vitalIndicators) {
    start = Math.min(start, vital.timestamp)
    end = Math.max(end, vital.timestamp)
  }
  return { start, duration: Math.max(0, end - start) }
}

export const placeVitals = (
  vitalIndicators: readonly VitalIndicator[],
  bounds: TraceBounds,
): readonly PlacedVital[] =>
  vitalIndicators.map((vital) => ({
    ...vital,
    percent: bounds.duration <= 0 ? 50 : ratioOf(vital.timestamp, bounds) * 100,
  }))

const niceTickStep = (durationMs: number, maxIntervals = 7): number => {
  const raw = Math.max(durationMs, 1) / maxIntervals
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const multiplier = [1, 2, 2.5, 5, 10].find((value) => value * magnitude >= raw) ?? 10
  return multiplier * magnitude
}

export const ticksOf = (bounds: TraceBounds): readonly Tick[] => {
  if (bounds.duration <= 0) {
    return [
      { percent: 0, label: formatTraceDuration(0, { padZero: true }) },
      { percent: 100, label: formatTraceDuration(0, { padZero: true }) },
    ]
  }
  const totalMs = bounds.duration * 1000
  const step = niceTickStep(totalMs)
  const ticks: Tick[] = []
  for (let index = 0; index * step <= totalMs + 1e-9; index += 1) {
    const value = index * step
    ticks.push({
      percent: (value / totalMs) * 100,
      label: formatTraceDuration(value, { padZero: true }),
    })
  }
  const last = ticks.at(-1)
  if (last === undefined || last.percent < 99.99) {
    if (last !== undefined && 100 - last.percent < 8) ticks.pop()
    ticks.push({ percent: 100, label: formatTraceDuration(totalMs, { padZero: true }) })
  }
  return ticks
}

export const durationPlacement = (
  left: number,
  width: number,
): { readonly side: "inside" | "left" | "right"; readonly leftPercent: number } => {
  const end = left + width
  if (width >= 70) return { side: "inside", leftPercent: end }
  if (end <= 80) return { side: "right", leftPercent: end }
  if (left >= 20) return { side: "left", leftPercent: left }
  return { side: "inside", leftPercent: end }
}

const collapseRows = (rows: readonly PreviewRow[], limit = MAX_ROWS): readonly PreviewRow[] => {
  if (rows.length <= limit) return rows
  const currentIndex = rows.findIndex((row) => "current" in row && row.current)
  const focusIndex = currentIndex >= 0 ? currentIndex : 0
  const windowSize = limit - 2
  const start = Number.clamp(focusIndex - Math.floor(windowSize / 2), {
    minimum: 0,
    maximum: rows.length - windowSize,
  })
  const end = start + windowSize
  const collapsed: PreviewRow[] = []
  if (start > 0) collapsed.push({ kind: "gap", key: "gap-start", count: start })
  collapsed.push(...rows.slice(start, end))
  if (end < rows.length) {
    collapsed.push({ kind: "gap", key: "gap-end", count: rows.length - end })
  }
  return collapsed
}

const errorRowOf = (
  error: TraceError,
  depth: number,
  current: CurrentItem,
  bounds: TraceBounds,
): ErrorRow => ({
  kind: "error",
  key: `error:${error.project_id}:${error.event_id}`,
  depth,
  current: error === current,
  error,
  severity: errorSeverity(error),
  markerLeft: ratioOf(error.timestamp, bounds),
})

const widthPercentOf = (start: number, end: number, bounds: TraceBounds): number =>
  bounds.duration <= 0
    ? 100
    : Number.clamp(((end - start) / bounds.duration) * 100, { minimum: 0, maximum: 100 })

const missingRowOf = (
  previous: TraceLayoutNode | undefined,
  node: TraceLayoutNode,
  bounds: TraceBounds,
): MissingRow | undefined => {
  if (previous === undefined || previous.parentKey !== node.parentKey) return undefined
  if (previous.span.is_transaction || node.span.is_transaction) return undefined
  if (previous.span.project_id !== node.span.project_id) return undefined
  const start = previous.span.end_timestamp
  const end = node.span.start_timestamp
  if (end - start < 0.1) return undefined
  return {
    kind: "missing",
    key: `missing:${previous.key}:${node.key}`,
    depth: node.depth,
    current: false,
    severity: undefined,
    left: ratioOf(start, bounds) * 100,
    width: widthPercentOf(start, end, bounds),
    durationMs: (end - start) * 1000,
  }
}

const spanRowOf = (node: TraceLayoutNode, bounds: TraceBounds, current: CurrentItem): SpanRow => ({
  ...node,
  kind: "span",
  current: node.span === current || node.errors.some((error) => error === current),
  left: ratioOf(node.span.start_timestamp, bounds) * 100,
  width: widthPercentOf(node.span.start_timestamp, node.span.end_timestamp, bounds),
  barColor: spanBarColor(node.span.op),
  markers: node.errors.map((error) =>
    Number.clamp(ratioOf(error.timestamp, bounds) * 100, { minimum: 2, maximum: 98 }),
  ),
})

const rowMatchesFilter = (row: SpanRow | ErrorRow, filter: string): boolean => {
  if (row.kind === "error") {
    return row.error.title.toLowerCase().includes(filter)
  }
  const op = Option.getOrElse(row.span.op, () => "")
  const description = Option.getOrElse(row.span.description, () => "")
  return (
    op.toLowerCase().includes(filter) ||
    description.toLowerCase().includes(filter) ||
    row.span.span_id.toLowerCase().includes(filter)
  )
}

const filterRows = (rows: readonly ContentPreviewRow[], filter: string) => {
  const query = filter.trim().toLowerCase()
  if (query === "") return rows
  const kept = new Set<string>()
  for (const row of rows.toReversed()) {
    if (row.kind !== "span" || (!kept.has(row.key) && !rowMatchesFilter(row, query))) continue
    kept.add(row.key)
    if (row.parentKey !== undefined) kept.add(row.parentKey)
  }
  return rows.filter((row) => {
    if (row.kind === "span") return kept.has(row.key)
    if (row.kind === "error") return rowMatchesFilter(row, query)
    return row.kind === "trace"
  })
}

export const buildRows = (
  nodes: readonly TraceLayoutNode[],
  errors: readonly TraceError[],
  bounds: TraceBounds,
  options: { readonly current: CurrentItem; readonly collapse: boolean; readonly filter: string },
): readonly PreviewRow[] => {
  const rows: ContentPreviewRow[] = []
  if (nodes.length === 0) {
    rows.push({
      kind: "trace",
      key: "trace-root",
      depth: 0,
      current: false,
      childCount: errors.length,
      severity: highestSeverity(errors),
    })
  }
  const attached = new Set<TraceError>()
  let previous: TraceLayoutNode | undefined
  for (const node of nodes) {
    for (const error of node.errors) attached.add(error)
    const missing = missingRowOf(previous, node, bounds)
    if (missing !== undefined) rows.push(missing)
    rows.push(spanRowOf(node, bounds, options.current))
    previous = node
  }
  for (const error of errors) {
    if (!attached.has(error)) rows.push(errorRowOf(error, 1, options.current, bounds))
  }
  const filtered = filterRows(rows, options.filter)
  return options.collapse ? collapseRows(filtered) : filtered
}
