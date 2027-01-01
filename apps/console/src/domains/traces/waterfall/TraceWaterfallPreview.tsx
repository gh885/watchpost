import { Link } from "@tanstack/react-router"
import { useVirtualizer } from "@tanstack/react-virtual"
import type {
  EventId,
  ProjectId,
  SpanId,
  TraceId,
  TraceResponse,
  TraceSpan,
} from "@watchpost/contract"
import { type Option } from "effect"
import { useEffect, useRef, type CSSProperties } from "react"
import { useTranslation } from "react-i18next"

import { traceBoundsOf } from "./layout.ts"
import { vitalIndicatorsOf } from "./TraceVitals.tsx"
import { RowLeft, RowRight, TickLabels } from "./TraceWaterfallRows.tsx"
import {
  boundsWithVitals,
  buildRows,
  placeVitals,
  ticksOf,
  type ContentPreviewRow,
  type PreviewRow,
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

const isFocusedRow = (row: PreviewRow, traceMode: boolean, selectedSpanId: SpanId | undefined) => {
  if (row.kind === "gap") return false
  if (traceMode) return row.kind === "span" && row.span.span_id === selectedSpanId
  return row.current
}

export function TraceWaterfallPreview({
  trace,
  traceId,
  projectId,
  projectSlugs,
  eventId,
  spanId,
  mode = "preview",
  selectedSpanId,
  spanFilter = "",
  onSelectSpan,
}: {
  readonly trace: TraceResponse
  readonly traceId: TraceId
  readonly projectId: ProjectId
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly eventId?: EventId | undefined
  readonly spanId: Option.Option<SpanId>
  readonly mode?: "preview" | "trace"
  readonly selectedSpanId?: SpanId | undefined
  readonly spanFilter?: string
  readonly onSelectSpan?: (span: TraceSpan | undefined) => void
}) {
  const { t } = useTranslation("issues")
  const traceMode = mode === "trace"
  const projectIds = new Set<ProjectId>()
  for (const span of trace.spans) projectIds.add(span.project_id)
  for (const error of trace.errors) projectIds.add(error.project_id)
  const showProject = projectIds.size > 1
  const baseBounds = traceBoundsOf(trace)
  const vitalIndicators = vitalIndicatorsOf(trace.spans)
  const bounds = boundsWithVitals(baseBounds, vitalIndicators)
  const ticks = ticksOf(bounds)
  const vitals = placeVitals(vitalIndicators, bounds)
  const rows = buildRows(trace, bounds, eventId, spanId, {
    collapse: !traceMode,
    filter: traceMode ? spanFilter : "",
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
  const focusIndex = rows.findIndex((row) => isFocusedRow(row, traceMode, selectedSpanId))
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
                search={{ projectId: row.error.project_id, eventId: row.error.event_id }}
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
                onSelectSpan?.(row.kind === "span" ? row.span : undefined)
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
