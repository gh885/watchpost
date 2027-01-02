import { IconChevron } from "@sentry/icons/chevron"
import { IconSpan } from "@sentry/icons/span"
import { IconWarning } from "@sentry/icons/warning"
import type { ProjectId, TraceId } from "@watchpost/contract"
import { Number, Option } from "effect"
import type { CSSProperties } from "react"
import { useTranslation } from "react-i18next"

import { formatTraceDuration } from "#/domains/traces/format.ts"

import { TraceVitalLine, TraceVitalPill, type PlacedVital } from "./TraceVitals.tsx"
import {
  durationPlacement,
  type ContentPreviewRow,
  type ErrorRow,
  type SpanRow,
  type Tick,
  type TraceRootRow,
} from "./waterfall-model.ts"

const rowStyle = (depth: number, extra = 0): CSSProperties => ({
  paddingInlineStart: `${8 + depth * 22 + extra}px`,
})

function ProjectChip({ label }: { readonly label: string | undefined }) {
  if (label === undefined) return null
  return (
    <span className="console-issue-detail-trace-project" title={label}>
      {label}
    </span>
  )
}

function SpanLabel({
  row,
  projectLabel,
}: {
  readonly row: SpanRow
  readonly projectLabel: string | undefined
}) {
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
      <ProjectChip label={projectLabel} />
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

function ErrorLabel({
  row,
  projectLabel,
}: {
  readonly row: ErrorRow
  readonly projectLabel: string | undefined
}) {
  const { t } = useTranslation("issues")
  const level = Option.getOrElse(row.error.level, () => "default")
  const label = (() => {
    switch (level) {
      case "error":
        return t("detail.trace.level.error")
      case "fatal":
        return t("detail.trace.level.fatal")
      case "warning":
        return t("detail.trace.level.warning")
      case "info":
        return t("detail.trace.level.info")
      case "debug":
        return t("detail.trace.level.debug")
      default:
        return t("detail.trace.level.default")
    }
  })()
  return (
    <>
      <IconWarning size="xs" aria-hidden="true" className="console-issue-detail-trace-kind-icon" />
      <ProjectChip label={projectLabel} />
      <span className="console-issue-detail-trace-op">{label}</span>
      <span className="console-issue-detail-trace-dash"> — </span>
      <span className="console-issue-detail-trace-desc" title={row.error.title}>
        {row.error.title}
      </span>
    </>
  )
}

function TraceLabel({ row, traceId }: { readonly row: TraceRootRow; readonly traceId: TraceId }) {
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

export function RowLeft({
  row,
  traceId,
  projectSlugs,
  showProject = false,
}: {
  readonly row: ContentPreviewRow
  readonly traceId: TraceId
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly showProject?: boolean | undefined
}) {
  const projectLabel = (projectId: ProjectId): string | undefined =>
    showProject ? (projectSlugs?.get(projectId) ?? projectId) : undefined
  return (
    <div
      className="console-issue-detail-trace-left"
      style={rowStyle(row.depth, row.kind === "missing" ? 36 : 0)}
    >
      {row.kind === "span" && (
        <SpanLabel row={row} projectLabel={projectLabel(row.span.project_id)} />
      )}
      {row.kind === "error" && (
        <ErrorLabel row={row} projectLabel={projectLabel(row.error.project_id)} />
      )}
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

export type RowRightProps = {
  readonly row: ContentPreviewRow
  readonly ticks: readonly Tick[]
  readonly vitals: readonly PlacedVital[]
}

function durationLabel(row: ContentPreviewRow) {
  if (row.kind !== "span" && row.kind !== "missing") return undefined
  const durationMs =
    row.kind === "span"
      ? (row.span.end_timestamp - row.span.start_timestamp) * 1000
      : row.durationMs
  return { ...durationPlacement(row.left, row.width), text: formatTraceDuration(durationMs) }
}

export function RowRight({ row, ticks, vitals }: RowRightProps) {
  const placement = durationLabel(row)
  return (
    <div className="console-issue-detail-trace-right">
      <GridLines ticks={ticks} />
      <VitalLines vitals={vitals} />
      {row.kind === "span" && (
        <>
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
        </>
      )}
      {row.kind === "missing" && (
        <span
          className="console-issue-detail-trace-bar"
          data-missing="true"
          style={{ left: `${row.left}%`, width: `${row.width}%` }}
        />
      )}
      {placement !== undefined && (
        <span
          className="console-issue-detail-trace-duration"
          data-side={placement.side}
          style={{ left: `${placement.leftPercent}%` }}
        >
          {placement.text}
        </span>
      )}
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

function tickAlignment(index: number, count: number) {
  if (index === 0) return "start"
  return index === count - 1 ? "end" : "middle"
}

export function TickLabels({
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
            data-align={tickAlignment(index, ticks.length)}
            style={{ left: `${tick.percent}%` }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  )
}
