import { Link } from "@tanstack/react-router"
import type {
  EventId,
  ProjectId,
  SpanId,
  TraceId,
  TraceResponse,
  TraceSpan,
} from "@watchpost/contract"
import { type Option } from "effect"
import { useEffect, useRef } from "react"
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
} from "./waterfall-model.ts"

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

  const renderRowContent = (row: ContentPreviewRow, index: number) => ({
    className: "console-issue-detail-trace-row",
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
  )
}
