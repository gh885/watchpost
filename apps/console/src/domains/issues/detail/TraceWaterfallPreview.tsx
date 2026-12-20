import { IconChevron } from "@sentry/icons/chevron"
import { IconSpan } from "@sentry/icons/span"
import { IconWarning } from "@sentry/icons/warning"
import { Link } from "@tanstack/react-router"
import type { TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Option } from "effect"
import { useEffect, useMemo, useRef, type CSSProperties } from "react"
import { useTranslation } from "react-i18next"

import { layoutTrace } from "#/domains/traces/layout.ts"

const MAX_ROWS = 24

const BAR_PALETTE = [
  "#7553FF",
  "#5D3EB2",
  "#50219C",
  "#7C2282",
  "#B0009C",
  "#F0369A",
  "#FA6769",
  "#FF9838",
  "#FFD00E",
  "#BACE05",
  "#67C800",
  "#7553FF",
  "#5D3EB2",
  "#50219C",
  "#7C2282",
  "#B0009C",
  "#F0369A",
  "#FA6769",
] as const

type Severity = "error" | "warning" | "info"

type TraceBounds = {
  readonly start: number
  readonly duration: number
}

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

type GapRow = {
  readonly kind: "gap"
  readonly key: string
  readonly count: number
}

type PreviewRow = TraceRootRow | SpanRow | ErrorRow | GapRow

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

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value))

const formatTraceDuration = (durationMs: number, precision = 2): string => {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "0ms"
  const format = (value: number, unit: string) =>
    value === 0 ? `0${unit}` : `${value.toFixed(precision)}${unit}`
  if (durationMs < 1000) return format(durationMs, "ms")
  if (durationMs < 60000) return format(durationMs / 1000, "s")
  if (durationMs < 3600000) return format(durationMs / 60000, "m")
  if (durationMs < 86400000) return format(durationMs / 3600000, "h")
  return format(durationMs / 86400000, "d")
}

const letterIndex = (letter: string): number => {
  const index = "abcdefghijklmnopqrstuvwxyz".indexOf(letter)
  return index <= 0 ? 0 : index
}

const pickBarColor = (op: Option.Option<string>): string => {
  const input = Option.getOrNull(op)
  if (input === null || input.length < 3) return BAR_PALETTE[4]
  if (input === "default") return BAR_PALETTE[4]
  if (input === "transaction") return BAR_PALETTE[8]
  if (input === "http") return BAR_PALETTE[10]
  if (input === "db") return BAR_PALETTE[17]
  const index =
    (letterIndex(input[0] ?? "") +
      letterIndex(input[1] ?? "") +
      letterIndex(input[2] ?? "") +
      letterIndex(input[3] ?? "")) %
    BAR_PALETTE.length
  return BAR_PALETTE[index] ?? BAR_PALETTE[0]
}

const traceBoundsOf = (trace: TraceResponse): TraceBounds => {
  if (trace.spans.length === 0) {
    return { start: trace.errors[0]?.timestamp ?? 0, duration: 0 }
  }
  let start = Number.POSITIVE_INFINITY
  let end = Number.NEGATIVE_INFINITY
  for (const span of trace.spans) {
    start = Math.min(start, span.start_timestamp)
    end = Math.max(end, span.end_timestamp)
  }
  return { start, duration: Math.max(0, end - start) }
}

const ratioOf = (timestamp: number, bounds: TraceBounds): number =>
  bounds.duration <= 0 ? 0.5 : clamp((timestamp - bounds.start) / bounds.duration, 0, 1)

const formatTick = (durationMs: number): string => {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "0.00ms"
  if (durationMs < 1000) return `${durationMs.toFixed(2)}ms`
  if (durationMs < 60000) return `${(durationMs / 1000).toFixed(2)}s`
  if (durationMs < 3600000) return `${(durationMs / 60000).toFixed(2)}m`
  return `${(durationMs / 3600000).toFixed(2)}h`
}

const niceTickStep = (durationMs: number, maxIntervals = 7): number => {
  const raw = Math.max(durationMs, 1) / maxIntervals
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const multiplier = [1, 2, 2.5, 5, 10].find((value) => value * magnitude >= raw) ?? 10
  return multiplier * magnitude
}

const ticksOf = (bounds: TraceBounds): readonly Tick[] => {
  if (bounds.duration <= 0) {
    return [
      { percent: 0, label: "0.00ms" },
      { percent: 100, label: "0.00ms" },
    ]
  }
  const totalMs = bounds.duration * 1000
  const step = niceTickStep(totalMs)
  const ticks: Tick[] = []
  for (let index = 0; index * step <= totalMs + 1e-9; index += 1) {
    const value = index * step
    ticks.push({ percent: (value / totalMs) * 100, label: formatTick(value) })
  }
  const last = ticks.at(-1)
  if (last === undefined || last.percent < 99.99) {
    if (last !== undefined && 100 - last.percent < 8) ticks.pop()
    ticks.push({ percent: 100, label: formatTick(totalMs) })
  }
  return ticks
}

const collapseRows = (rows: readonly PreviewRow[]): readonly PreviewRow[] => {
  if (rows.length <= MAX_ROWS) return rows
  const currentIndex = rows.findIndex((row) => "current" in row && row.current)
  const focusIndex = currentIndex >= 0 ? currentIndex : 0
  const windowSize = MAX_ROWS - 2
  const start = clamp(focusIndex - Math.floor(windowSize / 2), 0, rows.length - windowSize)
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

const buildRows = (
  trace: TraceResponse,
  bounds: TraceBounds,
  currentEventId: string,
  currentSpanId: Option.Option<string>,
): readonly PreviewRow[] => {
  const rows: PreviewRow[] = []
  const nodes = layoutTrace(trace.spans, trace.errors)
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
  const currentErrorExists = trace.errors.some((error) => error.event_id === currentEventId)
  const activeSpanId = Option.getOrNull(currentSpanId)
  if (nodes.length === 0) {
    const rootSeverity = trace.errors.reduce<Severity | undefined>(
      (current, error) => severityOf(current, severityOfLevel(error.level)),
      undefined,
    )
    rows.push({
      kind: "trace",
      key: "trace-root",
      depth: 0,
      current: false,
      childCount: trace.errors.length,
      severity: rootSeverity,
    })
    for (const error of trace.errors) {
      rows.push(errorRowOf(error, 1, currentEventId, bounds))
    }
    return collapseRows(rows)
  }
  const attached = new Set<string>()
  for (const node of nodes) {
    const { span, errors } = node
    for (const error of errors) attached.add(error.event_id)
    const currentByError = errors.some((error) => error.event_id === currentEventId)
    rows.push({
      kind: "span",
      key: `span:${span.span_id}`,
      depth: node.depth,
      current: currentByError || (!currentErrorExists && activeSpanId === span.span_id),
      span,
      childCount: childCounts.get(span.span_id) ?? 0,
      severity: spanSeverity.get(span.span_id),
      left: ratioOf(span.start_timestamp, bounds) * 100,
      width:
        bounds.duration <= 0
          ? 100
          : clamp(((span.end_timestamp - span.start_timestamp) / bounds.duration) * 100, 0, 100),
      barColor: pickBarColor(span.op),
      markers: errors.map((error) => clamp(ratioOf(error.timestamp, bounds) * 100, 2, 98)),
    })
  }
  for (const error of trace.errors) {
    if (!attached.has(error.event_id)) {
      rows.push(errorRowOf(error, 1, currentEventId, bounds))
    }
  }
  return collapseRows(rows)
}

const rowStyle = (depth: number): CSSProperties => ({
  paddingInlineStart: `${8 + depth * 22}px`,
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

function RowLeft({
  row,
  traceId,
}: {
  readonly row: TraceRootRow | SpanRow | ErrorRow
  readonly traceId: string
}) {
  return (
    <div className="console-issue-detail-trace-left" style={rowStyle(row.depth)}>
      {row.kind === "span" && <SpanLabel row={row} />}
      {row.kind === "error" && <ErrorLabel row={row} />}
      {row.kind === "trace" && <TraceLabel row={row} traceId={traceId} />}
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

function RowRight({
  row,
  ticks,
}: {
  readonly row: TraceRootRow | SpanRow | ErrorRow
  readonly ticks: readonly Tick[]
}) {
  if (row.kind === "span") {
    const end = row.left + row.width
    const side =
      row.width >= 70 ? "inside" : end <= 80 ? "right" : row.left >= 20 ? "left" : "inside"
    return (
      <div className="console-issue-detail-trace-right">
        <GridLines ticks={ticks} />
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
          data-side={side}
          style={{ left: `${side === "left" ? row.left : end}%` }}
        >
          {formatTraceDuration((row.span.end_timestamp - row.span.start_timestamp) * 1000)}
        </span>
      </div>
    )
  }
  if (row.kind === "error") {
    return (
      <div className="console-issue-detail-trace-right">
        <GridLines ticks={ticks} />
        <span
          className="console-issue-detail-trace-error-marker"
          data-severity={row.severity}
          style={{ left: `${clamp(row.markerLeft * 100, 2, 98)}%` }}
        >
          <IconWarning size="xs" aria-hidden="true" />
        </span>
      </div>
    )
  }
  return (
    <div className="console-issue-detail-trace-right">
      <GridLines ticks={ticks} />
    </div>
  )
}

function TickLabels({ ticks }: { readonly ticks: readonly Tick[] }) {
  return (
    <div className="console-issue-detail-trace-header" aria-hidden="true">
      <div className="console-issue-detail-trace-header-left" />
      <div className="console-issue-detail-trace-header-right">
        <GridLines ticks={ticks} />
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
  eventId,
  spanId,
}: {
  readonly trace: TraceResponse
  readonly traceId: string
  readonly projectId: string
  readonly eventId: string
  readonly spanId: Option.Option<string>
}) {
  const { t } = useTranslation("issues")
  const bounds = useMemo(() => traceBoundsOf(trace), [trace])
  const ticks = useMemo(() => ticksOf(bounds), [bounds])
  const rows = useMemo(
    () => buildRows(trace, bounds, eventId, spanId),
    [trace, bounds, eventId, spanId],
  )
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const grid = gridRef.current
    const current = grid?.querySelector<HTMLElement>('[data-current="true"]')
    if (!grid || !current) return () => undefined
    const frame = window.requestAnimationFrame(() => {
      const target = current.offsetTop - (grid.clientHeight - current.offsetHeight) / 2
      grid.scrollTop = Math.max(0, Math.min(target, grid.scrollHeight - grid.clientHeight))
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [rows, eventId])

  return (
    <div ref={gridRef} className="console-issue-detail-trace-grid">
      <TickLabels ticks={ticks} />
      {rows.map((row, index) =>
        row.kind === "gap" ? (
          <div key={row.key} className="console-issue-detail-trace-gap">
            {t("detail.trace.collapsed", { count: row.count })}
          </div>
        ) : (
          <Link
            key={row.key}
            to="/traces/$traceId"
            params={{ traceId }}
            search={{ projectId }}
            className="console-issue-detail-trace-row"
            data-current={row.current || undefined}
            data-severity={row.severity}
            data-kind={row.kind}
            data-stripe={index % 2 === 1 || undefined}
          >
            <RowLeft row={row} traceId={traceId} />
            <RowRight row={row} ticks={ticks} />
          </Link>
        ),
      )}
    </div>
  )
}
