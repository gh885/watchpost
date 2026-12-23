import type { EventId, SpanId, TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Number, Option } from "effect"

import { formatTraceDuration } from "#/domains/traces/format.ts"
import { spanBarColor } from "#/domains/traces/palette.ts"

import { layoutTrace, type TraceBounds } from "./layout.ts"
import type { PlacedVital, VitalIndicator } from "./TraceVitals.tsx"

const MAX_ROWS = 24

export type Severity = "error" | "warning" | "info"

export type TraceRootRow = {
  readonly kind: "trace"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly childCount: number
  readonly severity: Severity | undefined
}

export type SpanRow = {
  readonly kind: "span"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly span: TraceSpan
  readonly childCount: number
  readonly severity: Severity | undefined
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

type SpanGraph = {
  readonly spansById: ReadonlyMap<string, TraceSpan>
  readonly parentOf: ReadonlyMap<string, string>
  readonly childCounts: ReadonlyMap<string, number>
  readonly spanSeverity: ReadonlyMap<string, Severity>
}

const severityRank: Record<Severity, number> = { info: 0, warning: 1, error: 2 }

const severityOf = (candidate: Severity | undefined, next: Severity): Severity =>
  candidate === undefined ? next : severityRank[next] > severityRank[candidate] ? next : candidate

const severityOfLevel = (level: Option.Option<string>): Severity => {
  const value = Option.getOrElse(level, () => "error")
  if (value === "error" || value === "fatal") return "error"
  if (value === "warning") return "warning"
  return "info"
}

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
  const side = width >= 70 ? "inside" : end <= 80 ? "right" : left >= 20 ? "left" : "inside"
  return { side, leftPercent: side === "left" ? left : end }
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
  currentEventId: EventId | undefined,
  bounds: TraceBounds,
): ErrorRow => ({
  kind: "error",
  key: `error:${error.event_id}`,
  depth,
  current: error.event_id === currentEventId,
  error,
  severity: severityOfLevel(error.level),
  markerLeft: ratioOf(error.timestamp, bounds),
})

const spanGraphOf = (trace: TraceResponse): SpanGraph => {
  const spansById = new Map<string, TraceSpan>(trace.spans.map((span) => [span.span_id, span]))
  const parentOf = new Map<string, string>()
  const childCounts = new Map<string, number>()
  for (const span of trace.spans) {
    const parent = Option.getOrNull(span.parent_span_id)
    if (parent !== null && spansById.has(parent)) {
      parentOf.set(span.span_id, parent)
      childCounts.set(parent, (childCounts.get(parent) ?? 0) + 1)
    }
  }
  const spanSeverity = new Map<string, Severity>()
  for (const error of trace.errors) {
    let cursor = Option.getOrNull(error.span_id)
    const severity = severityOfLevel(error.level)
    while (cursor !== null && spansById.has(cursor)) {
      spanSeverity.set(cursor, severityOf(spanSeverity.get(cursor), severity))
      cursor = parentOf.get(cursor) ?? null
    }
  }
  return { spansById, parentOf, childCounts, spanSeverity }
}

const missingRowOf = (
  previous: TraceSpan | null,
  span: TraceSpan,
  depth: number,
  bounds: TraceBounds,
): MissingRow | null => {
  if (previous === null || previous.is_transaction || span.is_transaction) return null
  const gap = span.start_timestamp - previous.end_timestamp
  if (gap < 0.1) return null
  return {
    kind: "missing",
    key: `missing:${previous.span_id}:${span.span_id}`,
    depth,
    current: false,
    severity: undefined,
    left: ratioOf(previous.end_timestamp, bounds) * 100,
    width:
      bounds.duration <= 0
        ? 100
        : Number.clamp((gap / bounds.duration) * 100, { minimum: 0, maximum: 100 }),
    durationMs: gap * 1000,
  }
}

const widthPercentOf = (start: number, end: number, bounds: TraceBounds): number =>
  bounds.duration <= 0
    ? 100
    : Number.clamp(((end - start) / bounds.duration) * 100, { minimum: 0, maximum: 100 })

const spanRowOf = (
  span: TraceSpan,
  depth: number,
  errors: readonly TraceError[],
  graph: SpanGraph,
  bounds: TraceBounds,
  currentEventId: EventId | undefined,
  currentErrorExists: boolean,
  activeSpanId: SpanId | null,
): SpanRow => ({
  kind: "span",
  key: `span:${span.project_id}:${span.span_id}`,
  depth,
  current:
    errors.some((error) => error.event_id === currentEventId) ||
    (!currentErrorExists && activeSpanId === span.span_id),
  span,
  childCount: graph.childCounts.get(span.span_id) ?? 0,
  severity: graph.spanSeverity.get(span.span_id),
  left: ratioOf(span.start_timestamp, bounds) * 100,
  width: widthPercentOf(span.start_timestamp, span.end_timestamp, bounds),
  barColor: spanBarColor(span.op),
  markers: errors.map((error) =>
    Number.clamp(ratioOf(error.timestamp, bounds) * 100, { minimum: 2, maximum: 98 }),
  ),
})

const errorOnlyRows = (
  trace: TraceResponse,
  bounds: TraceBounds,
  currentEventId: EventId | undefined,
): readonly PreviewRow[] => {
  const rootSeverity = trace.errors.reduce<Severity | undefined>(
    (current, error) => severityOf(current, severityOfLevel(error.level)),
    undefined,
  )
  return [
    {
      kind: "trace",
      key: "trace-root",
      depth: 0,
      current: false,
      childCount: trace.errors.length,
      severity: rootSeverity,
    },
    ...trace.errors.map((error) => errorRowOf(error, 1, currentEventId, bounds)),
  ]
}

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

const filterSpanRows = (
  rows: readonly PreviewRow[],
  graph: SpanGraph,
  filter: string,
): readonly PreviewRow[] => {
  const query = filter.trim().toLowerCase()
  if (query === "") return rows
  const kept = new Set<string>()
  for (const row of rows) {
    if (row.kind !== "span" || !rowMatchesFilter(row, query)) continue
    let cursor: string | undefined = row.span.span_id
    while (cursor !== undefined && !kept.has(cursor)) {
      kept.add(cursor)
      cursor = graph.parentOf.get(cursor)
    }
  }
  return rows.filter((row) => {
    if (row.kind === "span") return kept.has(row.span.span_id)
    if (row.kind === "error") return rowMatchesFilter(row, query)
    return row.kind === "trace"
  })
}

const collapseOrFilter = (
  rows: readonly PreviewRow[],
  options: { readonly collapse: boolean; readonly filter: string },
): readonly PreviewRow[] => (options.collapse ? collapseRows(rows) : rows)

export const buildRows = (
  trace: TraceResponse,
  bounds: TraceBounds,
  currentEventId: EventId | undefined,
  currentSpanId: Option.Option<SpanId>,
  options: { readonly collapse: boolean; readonly filter: string },
): readonly PreviewRow[] => {
  const nodes = layoutTrace(trace.spans, trace.errors)
  if (nodes.length === 0) {
    const errorRows = errorOnlyRows(trace, bounds, currentEventId)
    const query = options.filter.trim().toLowerCase()
    const filtered =
      query === ""
        ? errorRows
        : errorRows.filter(
            (row) =>
              row.kind === "trace" ||
              (row.kind === "error" && row.error.title.toLowerCase().includes(query)),
          )
    return collapseOrFilter(filtered, options)
  }
  const graph = spanGraphOf(trace)
  const currentErrorExists = trace.errors.some((error) => error.event_id === currentEventId)
  const activeSpanId = Option.getOrNull(currentSpanId)
  const rows: PreviewRow[] = []
  const attached = new Set<string>()
  let previous: TraceSpan | null = null
  for (const node of nodes) {
    for (const error of node.errors) attached.add(error.event_id)
    const missing = missingRowOf(previous, node.span, node.depth, bounds)
    if (missing !== null) rows.push(missing)
    rows.push(
      spanRowOf(
        node.span,
        node.depth,
        node.errors,
        graph,
        bounds,
        currentEventId,
        currentErrorExists,
        activeSpanId,
      ),
    )
    previous = missing === null ? node.span : null
  }
  for (const error of trace.errors) {
    if (!attached.has(error.event_id)) rows.push(errorRowOf(error, 1, currentEventId, bounds))
  }
  return collapseOrFilter(filterSpanRows(rows, graph, options.filter), options)
}
