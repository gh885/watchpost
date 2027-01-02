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

import {
  formatDurationColumn,
  formatTraceCount,
  isNonFailureStatus,
} from "#/domains/traces/format.ts"
import { traceBoundsOf, type TraceLayoutNode } from "#/domains/traces/waterfall/layout.ts"
import { copyWithToast } from "#/shared/clipboard.ts"
import { formatUtcDateTime } from "#/shared/format.ts"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent } from "@/components/ui/card.tsx"
import { Separator } from "@/components/ui/separator.tsx"

const rootSpanOf = (nodes: readonly TraceLayoutNode[]): TraceSpan | undefined => {
  const top = nodes.find(({ span }) => span.is_transaction && Option.isNone(span.parent_span_id))
  const root = nodes.find((node) => node.parentKey === undefined && node.span.is_transaction)
  return (top ?? root ?? nodes.find(({ span }) => span.is_transaction) ?? nodes[0])?.span
}

const traceProjectLabels = (
  trace: TraceResponse,
  root: TraceSpan | undefined,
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

function TraceMetadata({
  trace,
  traceId,
  projectSlug,
  projectSlugs,
  root,
  start,
}: TraceHeaderProps & {
  readonly root: TraceSpan | undefined
  readonly start: number
}) {
  const { t, i18n } = useTranslation("traces")
  const projects = traceProjectLabels(trace, root, projectSlugs, projectSlug)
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
      value: formatUtcDateTime(start, i18n.language),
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
            <span className="me-1.5 flex h-3 items-center">
              <Separator orientation="vertical" />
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
            <Button
              variant="ghost"
              size="icon-xs"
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
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function TraceDetailHeader({
  nodes,
  ...props
}: TraceHeaderProps & { readonly nodes: readonly TraceLayoutNode[] }) {
  const { t, i18n } = useTranslation("traces")
  const { trace, traceId } = props
  const root = rootSpanOf(nodes)
  const bounds = traceBoundsOf(trace)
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
    <Card size="sm">
      <CardContent className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <h1
              className="min-w-0 truncate text-base leading-tight font-medium text-foreground"
              title={title}
            >
              {title}
            </h1>
            {status !== undefined && (
              <Badge variant={isNonFailureStatus(status) ? "default" : "destructive"}>
                {status}
              </Badge>
            )}
          </div>
          <TraceMetadata {...props} root={root} start={bounds.start} />
        </div>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {stats.map(([label, value]) => (
            <li key={label} className="flex items-baseline gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              <span className="text-base font-medium text-foreground tabular-nums">{value}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
