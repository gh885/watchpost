import { Link } from "@tanstack/react-router"
import { useVirtualizer } from "@tanstack/react-virtual"
import type {
  EventId,
  ProjectId,
  SpanId,
  TraceError,
  TraceId,
  TraceResponse,
  TraceSpan,
} from "@watchpost/contract"
import { Option } from "effect"
import { useEffect, useRef, type CSSProperties } from "react"
import { useTranslation } from "react-i18next"

import { traceSpanSearch } from "#/domains/traces/search.ts"

import { layoutTrace, traceBoundsOf, type TraceLayoutNode } from "./layout.ts"
import { vitalIndicatorsOf } from "./TraceVitals.tsx"
import { RowLeft, RowRight, TickLabels } from "./TraceWaterfallRows.tsx"
import {
  boundsWithVitals,
  buildRows,
  placeVitals,
  ticksOf,
  type ContentPreviewRow,
} from "./waterfall-model.ts"

const TRACE_ROW_HEIGHT = 24
const TRACE_VIRTUAL_OVERSCAN = 8

const rowPosition = (start: number): CSSProperties => ({
  position: "absolute",
  top: 0,
  left: 0,
  width: "100%",
  height: `${TRACE_ROW_HEIGHT}px`,
  transform: `translateY(${start}px)`,
})

export type TraceWaterfallProps = {
  readonly trace: TraceResponse
  readonly traceId: TraceId
  readonly projectId: ProjectId
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
}

export function TraceWaterfallPreview({
  eventId,
  spanId,
  ...props
}: TraceWaterfallProps & {
  readonly eventId: EventId
  readonly spanId: Option.Option<SpanId>
}) {
  const { trace, projectId } = props
  const nodes = layoutTrace(trace.spans, trace.errors)
  const current =
    trace.errors.find((error) => error.project_id === projectId && error.event_id === eventId) ??
    trace.spans.find(
      (span) => span.project_id === projectId && Option.contains(spanId, span.span_id),
    )
  return <TraceWaterfall {...props} nodes={nodes} current={current} />
}

export function TraceWaterfall({
  trace,
  traceId,
  projectId,
  projectSlugs,
  nodes,
  current,
  spanFilter = "",
  onSelectSpan,
}: TraceWaterfallProps & {
  readonly nodes: readonly TraceLayoutNode[]
  readonly current: TraceSpan | TraceError | undefined
  readonly spanFilter?: string
  readonly onSelectSpan?: (span: TraceSpan | undefined) => void
}) {
  const { t } = useTranslation("issues")
  const projectIds = new Set<ProjectId>()
  for (const span of trace.spans) projectIds.add(span.project_id)
  for (const error of trace.errors) projectIds.add(error.project_id)
  const showProject = projectIds.size > 1
  const baseBounds = traceBoundsOf(trace)
  const vitalIndicators = vitalIndicatorsOf(trace.spans)
  const bounds = boundsWithVitals(baseBounds, vitalIndicators)
  const ticks = ticksOf(bounds)
  const vitals = placeVitals(vitalIndicators, bounds)
  const rows = buildRows(nodes, trace.errors, bounds, {
    current,
    collapse: onSelectSpan === undefined,
    filter: spanFilter,
  })
  const gridRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => gridRef.current,
    estimateSize: () => TRACE_ROW_HEIGHT,
    overscan: TRACE_VIRTUAL_OVERSCAN,
    useFlushSync: false,
  })
  const focusIndex = rows.findIndex((row) => row.kind !== "gap" && row.current)
  const focusKey = focusIndex >= 0 ? rows[focusIndex]?.key : undefined

  useEffect(() => {
    if (focusIndex < 0) return
    virtualizer.scrollToIndex(focusIndex, { align: "center" })
  }, [focusIndex, focusKey, virtualizer])

  const renderRowContent = (row: ContentPreviewRow, index: number, style: CSSProperties) => ({
    className: "console-issue-detail-trace-row",
    style,
    "data-severity": row.severity,
    "data-kind": row.kind,
    "data-stripe": index % 2 === 1 || undefined,
    children: (
      <>
        <RowLeft
          row={row}
          traceId={traceId}
          projectSlugs={projectSlugs}
          showProject={showProject}
        />
        <RowRight row={row} ticks={ticks} vitals={vitals} />
      </>
    ),
  })

  return (
    <div ref={gridRef} className="console-issue-detail-trace-grid">
      <TickLabels ticks={ticks} vitals={vitals} />
      <div style={{ position: "relative", height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((virtualItem) => {
          const row = rows[virtualItem.index]
          if (row === undefined) return null
          const style = rowPosition(virtualItem.start)
          if (row.kind === "gap") {
            return (
              <div key={row.key} className="console-issue-detail-trace-gap" style={style}>
                {t("detail.trace.collapsed", { count: row.count })}
              </div>
            )
          }
          const content = renderRowContent(row, virtualItem.index, style)
          if (onSelectSpan === undefined) {
            return (
              <Link
                key={row.key}
                {...content}
                to="/traces/$traceId"
                params={{ traceId }}
                search={traceSpanSearch(projectId, row.kind === "span" ? row.span : undefined)}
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
                search={{ projectId: row.error.project_id, eventId: row.error.event_id }}
              />
            )
          }
          return (
            <button
              key={row.key}
              {...content}
              type="button"
              data-selected={row.current || undefined}
              onClick={() => {
                onSelectSpan(row.kind === "span" ? row.span : undefined)
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
