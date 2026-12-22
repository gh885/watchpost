import { IconCalendar } from "@sentry/icons/calendar"
import { IconCopy } from "@sentry/icons/copy"
import { IconCopyId } from "@sentry/icons/copyId"
import { IconGlobe } from "@sentry/icons/globe"
import { IconProject } from "@sentry/icons/project"
import { IconReleases } from "@sentry/icons/releases"
import type { ProjectId, TraceId, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Option } from "effect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { copyWithToast } from "#/shared/lib/clipboard.ts"

import { formatDurationColumn, formatTraceCount, formatUtcDateTime } from "./format.ts"
import { traceBoundsOf } from "./layout.ts"

const NON_FAILURE_STATUSES = new Set(["ok", "cancelled", "unknown"])

const rootSpanOf = (spans: readonly TraceSpan[]): TraceSpan | undefined => {
  const top = spans.find((span) => span.is_transaction && Option.isNone(span.parent_span_id))
  if (top !== undefined) return top
  const spanIds = new Set(spans.map((span) => span.span_id))
  const orphan = spans.find(
    (span) =>
      span.is_transaction &&
      Option.exists(span.parent_span_id, (parentId) => !spanIds.has(parentId)),
  )
  return orphan ?? spans.find((span) => span.is_transaction) ?? spans[0]
}

const traceProjectLabels = (
  trace: TraceResponse,
  projectSlugs: ReadonlyMap<ProjectId, string> | undefined,
  fallbackSlug: string | undefined,
): readonly string[] => {
  const seen = new Set<ProjectId>()
  const labels: string[] = []
  const add = (id: ProjectId) => {
    if (seen.has(id)) return
    seen.add(id)
    labels.push(projectSlugs?.get(id) ?? id)
  }
  const root = rootSpanOf(trace.spans)
  if (root !== undefined) add(root.project_id)
  for (const span of trace.spans) add(span.project_id)
  for (const error of trace.errors) add(error.project_id)
  if (labels.length === 0 && fallbackSlug !== undefined) return [fallbackSlug]
  return labels
}

type MetadataItem = {
  readonly key: string
  readonly icon: ReactNode
  readonly value: string
  readonly label: string
}

export type TraceHeaderProps = {
  readonly trace: TraceResponse
  readonly traceId: TraceId
  readonly projectSlug: string | undefined
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
}

function traceHeaderData(trace: TraceResponse) {
  return { root: rootSpanOf(trace.spans), bounds: traceBoundsOf(trace) }
}

function TraceMetadata({ trace, traceId, projectSlug, projectSlugs }: TraceHeaderProps) {
  const { t, i18n } = useTranslation("traces")
  const { root, bounds } = traceHeaderData(trace)
  const projects = traceProjectLabels(trace, projectSlugs, projectSlug)
  const items: MetadataItem[] = [
    {
      key: "traceId",
      icon: <IconCopyId aria-hidden="true" size="xs" />,
      label: t("detail.metadata.traceId"),
      value: traceId,
    },
    {
      key: "startedAt",
      icon: <IconCalendar aria-hidden="true" size="xs" />,
      label: t("detail.metadata.startedAt"),
      value: formatUtcDateTime(bounds.start, i18n.language),
    },
  ]
  if (projects.length > 0) {
    items.push({
      key: "project",
      icon: <IconProject aria-hidden="true" size="xs" />,
      label: projects.length > 1 ? t("detail.metadata.projects") : t("detail.metadata.project"),
      value: projects.join(", "),
    })
  }
  if (root !== undefined && Option.isSome(root.release)) {
    items.push({
      key: "release",
      icon: <IconReleases aria-hidden="true" size="xs" />,
      label: t("detail.metadata.release"),
      value: root.release.value,
    })
  }
  if (root !== undefined && Option.isSome(root.environment)) {
    items.push({
      key: "environment",
      icon: <IconGlobe aria-hidden="true" size="xs" />,
      label: t("detail.metadata.environment"),
      value: root.environment.value,
    })
  }
  return (
    <ul className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {items.map((item, index) => (
        <li key={item.key} className="flex min-w-0 items-center gap-1.5">
          {index > 0 && (
            <span className="me-1.5 text-border-strong" aria-hidden="true">
              |
            </span>
          )}
          <span className="flex shrink-0 items-center" aria-hidden="true">
            {item.icon}
          </span>
          <span className="sr-only">{item.label}</span>
          <span className="min-w-0 truncate font-mono text-foreground" title={item.value}>
            {item.value}
          </span>
          {item.key === "traceId" && (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground"
              aria-label={t("detail.metadata.copyTraceId")}
              onClick={() => {
                void copyWithToast(
                  traceId,
                  t("detail.metadata.copied"),
                  t("detail.metadata.copyFailed"),
                )
              }}
            >
              <IconCopy aria-hidden="true" size="xs" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function TraceDetailHeader({ trace, traceId, projectSlug, projectSlugs }: TraceHeaderProps) {
  const { t, i18n } = useTranslation("traces")
  const { root, bounds } = traceHeaderData(trace)
  const title = Option.getOrElse(
    Option.orElse(root?.description ?? Option.none(), () => root?.op ?? Option.none()),
    () => traceId,
  )
  const status = root === undefined ? undefined : Option.getOrUndefined(root.status)
  const rootDurationMs =
    root === undefined
      ? bounds.duration * 1000
      : Math.max(0, (root.end_timestamp - root.start_timestamp) * 1000)
  const stats = [
    [t("detail.stats.rootDuration"), formatDurationColumn(rootDurationMs, i18n.language)],
    [t("detail.stats.spans"), formatTraceCount(trace.spans.length, i18n.language)],
    [t("detail.stats.issues"), formatTraceCount(trace.errors.length, i18n.language)],
  ] as const
  return (
    <header className="flex flex-col gap-2 rounded-md border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <h1
              className="min-w-0 truncate text-base leading-tight font-medium text-foreground"
              title={title}
            >
              {title}
            </h1>
            {status !== undefined && (
              <span
                className={
                  NON_FAILURE_STATUSES.has(status)
                    ? "rounded-sm bg-neutral-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                    : "rounded-sm bg-danger-muted px-1.5 py-0.5 text-xs text-destructive"
                }
              >
                {status}
              </span>
            )}
          </div>
          <TraceMetadata
            trace={trace}
            traceId={traceId}
            projectSlug={projectSlug}
            projectSlugs={projectSlugs}
          />
        </div>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {stats.map(([label, value]) => (
            <li key={label} className="flex items-baseline gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              <span className="text-base font-medium text-foreground tabular-nums">{value}</span>
            </li>
          ))}
        </ul>
      </div>
    </header>
  )
}
