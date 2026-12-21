import { IconChevron } from "@sentry/icons/chevron"
import { IconSpan } from "@sentry/icons/span"
import { IconWarning } from "@sentry/icons/warning"
import { Link } from "@tanstack/react-router"
import type { TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Number, Option } from "effect"
import { useEffect, useMemo, useRef, type CSSProperties } from "react"
import { useTranslation } from "react-i18next"

import { formatTraceDuration } from "./format.ts"
import { layoutTrace, traceBoundsOf, type TraceBounds } from "./layout.ts"
import { spanBarColor } from "./palette.ts"
import {
  TraceVitalLine,
  TraceVitalPill,
  vitalIndicatorsOf,
  type PlacedVital,
} from "./TraceVitals.tsx"

const MAX_ROWS = 24

type Severity = "error" | "warning" | "info"

type TraceRootRow = {
  readonly kind: "trace"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly childCount: number
  readonly severity: Severity | undefined
}

type SpanRow = {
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

type ErrorRow = {
  readonly kind: "error"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly error: TraceError
  readonly severity: Severity
  readonly markerLeft: number
}

type MissingRow = {
  readonly kind: "missing"
  readonly key: string
  readonly depth: number
  readonly current: boolean
  readonly severity: Severity | undefined
  readonly left: number
  readonly width: number
  readonly durationMs: number
}

type GapRow = {
  readonly kind: "gap"
  readonly key: string
  readonly count: number
}

type PreviewRow = TraceRootRow | SpanRow | ErrorRow | MissingRow | GapRow

type Tick = {
  readonly percent: number
  readonly label: string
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

const niceTickStep = (durationMs: number, maxIntervals = 7): number => {
  const raw = Math.max(durationMs, 1) / maxIntervals
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const multiplier = [1, 2, 2.5, 5, 10].find((value) => value * magnitude >= raw) ?? 10
  return multiplier * magnitude
}

const ticksOf = (bounds: TraceBounds): readonly Tick[] => {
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
  currentEventId: string,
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

type SpanGraph = {
  readonly spansById: ReadonlyMap<string, TraceSpan>
  readonly parentOf: ReadonlyMap<string, string>
  readonly childCounts: ReadonlyMap<string, number>
  readonly spanSeverity: ReadonlyMap<string, Severity>
}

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
  currentEventId: string,
  currentErrorExists: boolean,
  activeSpanId: string | null,
): SpanRow => ({
  kind: "span",
  key: `span:${span.span_id}`,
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
  currentEventId: string,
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

const buildRows = (
  trace: TraceResponse,
  bounds: TraceBounds,
  currentEventId: string,
  currentSpanId: Option.Option<string>,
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

const rowStyle = (depth: number, extra = 0): CSSProperties => ({
  paddingInlineStart: `${8 + depth * 22 + extra}px`,
})

function SpanLabel({ row }: { readonly row: SpanRow }) {
  const op = Option.getOrNull(row.span.op)
  const description = Option.getOrElse(row.span.description, () => row.span.span_id)
  return (
    <>
      {row.childCount > 0 && (
        <span className="console-issue-detail-trace-children">
          {row.childCount}
          <IconChevron direction="down" aria-hidden="true" />
        </span>
      )}
      <IconSpan size="xs" aria-hidden="true" className="console-issue-detail-trace-kind-icon" />
      {op !== null && op !== "default" && (
        <>
          <span className="console-issue-detail-trace-op">{op}</span>
          <span className="console-issue-detail-trace-dash"> — </span>
        </>
      )}
      <span className="console-issue-detail-trace-desc" title={description}>
        {description}
      </span>
    </>
  )
}

function ErrorLabel({ row }: { readonly row: ErrorRow }) {
  const { t } = useTranslation("issues")
  const level = Option.getOrElse(row.error.level, () => "default")
  const label =
    level === "error"
      ? t("detail.trace.level.error")
      : level === "fatal"
        ? t("detail.trace.level.fatal")
        : level === "warning"
          ? t("detail.trace.level.warning")
          : level === "info"
            ? t("detail.trace.level.info")
            : level === "debug"
              ? t("detail.trace.level.debug")
              : t("detail.trace.level.default")
  return (
    <>
      <IconWarning size="xs" aria-hidden="true" className="console-issue-detail-trace-kind-icon" />
      <span className="console-issue-detail-trace-op">{label}</span>
      <span className="console-issue-detail-trace-dash"> — </span>
      <span className="console-issue-detail-trace-desc" title={row.error.title}>
        {row.error.title}
      </span>
    </>
  )
}

function TraceLabel({ row, traceId }: { readonly row: TraceRootRow; readonly traceId: string }) {
  const { t } = useTranslation("issues")
  return (
    <>
      {row.childCount > 0 && (
        <span className="console-issue-detail-trace-children">
          {row.childCount}
          <IconChevron direction="down" aria-hidden="true" />
        </span>
      )}
      <span className="console-issue-detail-trace-op">{t("detail.event.trace")}</span>
      <span className="console-issue-detail-trace-dash"> — </span>
      <span className="console-issue-detail-trace-desc" title={traceId}>
        {traceId}
      </span>
    </>
  )
}

function MissingLabel() {
  const { t } = useTranslation("issues")
  return (
    <span className="console-issue-detail-trace-op">
      {t("detail.trace.missingInstrumentation")}
    </span>
  )
}

function RowLeft({
  row,
  traceId,
}: {
  readonly row: TraceRootRow | SpanRow | ErrorRow | MissingRow
  readonly traceId: string
}) {
  return (
    <div
      className="console-issue-detail-trace-left"
      style={rowStyle(row.depth, row.kind === "missing" ? 36 : 0)}
    >
      {row.kind === "span" && <SpanLabel row={row} />}
      {row.kind === "error" && <ErrorLabel row={row} />}
      {row.kind === "trace" && <TraceLabel row={row} traceId={traceId} />}
      {row.kind === "missing" && <MissingLabel />}
    </div>
  )
}

function GridLines({ ticks }: { readonly ticks: readonly Tick[] }) {
  return ticks
    .filter((tick) => tick.percent > 0 && tick.percent < 100)
    .map((tick) => (
      <span
        key={tick.percent}
        className="console-issue-detail-trace-gridline"
        style={{ left: `${tick.percent}%` }}
      />
    ))
}

function VitalLines({ vitals }: { readonly vitals: readonly PlacedVital[] }) {
  return vitals.map((vital) => <TraceVitalLine key={vital.key} vital={vital} />)
}

const durationPlacement = (
  left: number,
  width: number,
): { readonly side: "inside" | "left" | "right"; readonly leftPercent: number } => {
  const end = left + width
  const side = width >= 70 ? "inside" : end <= 80 ? "right" : left >= 20 ? "left" : "inside"
  return { side, leftPercent: side === "left" ? left : end }
}

type RowRightProps = {
  readonly row: TraceRootRow | SpanRow | ErrorRow | MissingRow
  readonly ticks: readonly Tick[]
  readonly vitals: readonly PlacedVital[]
}

function SpanRight({ row, ticks, vitals }: RowRightProps & { readonly row: SpanRow }) {
  const placement = durationPlacement(row.left, row.width)
  return (
    <div className="console-issue-detail-trace-right">
      <GridLines ticks={ticks} />
      <VitalLines vitals={vitals} />
      <span
        className="console-issue-detail-trace-bar"
        data-has-errors={row.markers.length > 0 || undefined}
        style={{
          left: `${row.left}%`,
          width: `${row.width}%`,
          backgroundColor: row.barColor,
        }}
      />
      {row.markers.map((marker, index) => (
        <span
          key={`${row.span.span_id}-${marker}-${index}`}
          className="console-issue-detail-trace-error-marker"
          style={{ left: `${marker}%` }}
        >
          <IconWarning size="xs" aria-hidden="true" />
        </span>
      ))}
      <span
        className="console-issue-detail-trace-duration"
        data-side={placement.side}
        style={{ left: `${placement.leftPercent}%` }}
      >
        {formatTraceDuration((row.span.end_timestamp - row.span.start_timestamp) * 1000)}
      </span>
    </div>
  )
}

function MissingRight({ row, ticks, vitals }: RowRightProps & { readonly row: MissingRow }) {
  const placement = durationPlacement(row.left, row.width)
  return (
    <div className="console-issue-detail-trace-right">
      <GridLines ticks={ticks} />
      <VitalLines vitals={vitals} />
      <span
        className="console-issue-detail-trace-bar"
        data-missing="true"
        style={{ left: `${row.left}%`, width: `${row.width}%` }}
      />
      <span
        className="console-issue-detail-trace-duration"
        data-side={placement.side}
        style={{ left: `${placement.leftPercent}%` }}
      >
        {formatTraceDuration(row.durationMs)}
      </span>
    </div>
  )
}

function RowRight({ row, ticks, vitals }: RowRightProps) {
  if (row.kind === "span") return <SpanRight row={row} ticks={ticks} vitals={vitals} />
  if (row.kind === "missing") {
    return <MissingRight row={row} ticks={ticks} vitals={vitals} />
  }
  return (
    <div className="console-issue-detail-trace-right">
      <GridLines ticks={ticks} />
      <VitalLines vitals={vitals} />
      {row.kind === "error" && (
        <span
          className="console-issue-detail-trace-error-marker"
          data-severity={row.severity}
          style={{ left: `${Number.clamp(row.markerLeft * 100, { minimum: 2, maximum: 98 })}%` }}
        >
          <IconWarning size="xs" aria-hidden="true" />
        </span>
      )}
    </div>
  )
}

function TickLabels({
  ticks,
  vitals,
}: {
  readonly ticks: readonly Tick[]
  readonly vitals: readonly PlacedVital[]
}) {
  return (
    <div className="console-issue-detail-trace-header" aria-hidden="true">
      <div className="console-issue-detail-trace-header-left" />
      <div className="console-issue-detail-trace-header-right">
        <GridLines ticks={ticks} />
        {vitals.map((vital) => (
          <TraceVitalLine key={vital.key} vital={vital} header />
        ))}
        {vitals.map((vital) => (
          <TraceVitalPill key={vital.key} vital={vital} />
        ))}
        {ticks.map((tick, index) => (
          <span
            key={`${tick.percent}-${tick.label}`}
            className="console-issue-detail-trace-tick"
            data-align={index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"}
            style={{ left: `${tick.percent}%` }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  )
}

export function TraceWaterfallPreview({
  trace,
  traceId,
  projectId,
  eventId = "",
  spanId = Option.none(),
  mode = "preview",
  selectedSpanId,
  spanFilter = "",
  onSelectSpan,
}: {
  readonly trace: TraceResponse
  readonly traceId: string
  readonly projectId: string
  readonly eventId?: string
  readonly spanId?: Option.Option<string>
  readonly mode?: "preview" | "trace"
  readonly selectedSpanId?: string | null
  readonly spanFilter?: string
  readonly onSelectSpan?: (span: TraceSpan | null) => void
}) {
  const { t } = useTranslation("issues")
  const traceMode = mode === "trace"
  const baseBounds = useMemo(() => traceBoundsOf(trace), [trace])
  const vitalIndicators = useMemo(() => vitalIndicatorsOf(trace.spans), [trace.spans])
  const bounds = useMemo(() => {
    let start = baseBounds.start
    let end = baseBounds.start + baseBounds.duration
    for (const vital of vitalIndicators) {
      start = Math.min(start, vital.timestamp)
      end = Math.max(end, vital.timestamp)
    }
    return { start, duration: Math.max(0, end - start) }
  }, [baseBounds, vitalIndicators])
  const ticks = useMemo(() => ticksOf(bounds), [bounds])
  const vitals = useMemo<readonly PlacedVital[]>(
    () =>
      vitalIndicators.map((vital) => ({
        ...vital,
        percent: bounds.duration <= 0 ? 50 : ratioOf(vital.timestamp, bounds) * 100,
      })),
    [bounds, vitalIndicators],
  )
  const rows = useMemo(
    () =>
      buildRows(trace, bounds, eventId, spanId, {
        collapse: !traceMode,
        filter: traceMode ? spanFilter : "",
      }),
    [bounds, eventId, spanFilter, spanId, trace, traceMode],
  )
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const grid = gridRef.current
    const selector = traceMode ? '[data-selected="true"]' : '[data-current="true"]'
    const current = grid?.querySelector<HTMLElement>(selector)
    if (!grid || !current) return () => undefined
    const frame = window.requestAnimationFrame(() => {
      const target = current.offsetTop - (grid.clientHeight - current.offsetHeight) / 2
      grid.scrollTop = Math.max(0, Math.min(target, grid.scrollHeight - grid.clientHeight))
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [rows, eventId, selectedSpanId, traceMode])

  const renderRowContent = (
    row: TraceRootRow | SpanRow | ErrorRow | MissingRow,
    index: number,
  ) => ({
    className: "console-issue-detail-trace-row",
    "data-severity": row.severity,
    "data-kind": row.kind,
    "data-stripe": index % 2 === 1 || undefined,
    children: (
      <>
        <RowLeft row={row} traceId={traceId} />
        <RowRight row={row} ticks={ticks} vitals={vitals} />
      </>
    ),
  })

  return (
    <div ref={gridRef} className="console-issue-detail-trace-grid">
      <TickLabels ticks={ticks} vitals={vitals} />
      {rows.map((row, index) => {
        if (row.kind === "gap") {
          return (
            <div key={row.key} className="console-issue-detail-trace-gap">
              {t("detail.trace.collapsed", { count: row.count })}
            </div>
          )
        }
        const content = renderRowContent(row, index)
        if (!traceMode) {
          return (
            <Link
              key={row.key}
              {...content}
              to="/traces/$traceId"
              params={{ traceId }}
              search={{ projectId }}
              data-current={row.current || undefined}
            />
          )
        }
        if (row.kind === "error") {
          return (
            <Link
              key={row.key}
              {...content}
              to="/issues/$issueId"
              params={{ issueId: row.error.issue_id }}
              search={{ projectId, eventId: row.error.event_id }}
            />
          )
        }
        const selected = row.kind === "span" && row.span.span_id === selectedSpanId
        return (
          <button
            key={row.key}
            {...content}
            type="button"
            data-selected={selected || undefined}
            onClick={() => {
              onSelectSpan?.(row.kind === "span" ? row.span : null)
            }}
          />
        )
      })}
    </div>
  )
}
