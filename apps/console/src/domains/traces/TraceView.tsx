import { Link } from "@tanstack/react-router"
import type { TraceError, TraceResponse, TraceSpan } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { layoutTrace } from "#/domains/traces/layout.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/index.ts"

const durationMs = (start: number, end: number): number => Math.max(0, (end - start) * 1000)

const formatDuration = (ms: number, locale: string): string =>
  ms >= 1000
    ? `${numberFormat(locale, { maximumFractionDigits: 2 }).format(ms / 1000)} s`
    : `${numberFormat(locale, { maximumFractionDigits: 2 }).format(ms)} ms`

const optText = (value: Option.Option<string>, fallback: string): string =>
  Option.getOrElse(value, () => fallback)

const spanLabel = (span: TraceSpan): string =>
  Option.getOrElse(
    Option.orElse(span.description, () => span.op),
    () => span.span_id,
  )

const spanStatus = (span: TraceSpan): string | undefined => Option.getOrUndefined(span.status)

function ErrorList({
  errors,
  projectId,
}: {
  readonly errors: readonly TraceError[]
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("traces")
  if (errors.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{t("errors.title", { count: errors.length })}</h2>
      <div className="overflow-hidden rounded-md border">
        {errors.map((error) => (
          <div
            key={error.event_id}
            className="flex items-center gap-3 border-b px-3 py-2 text-xs last:border-b-0"
          >
            <Badge variant="destructive">
              {Option.getOrElse(error.level, () => t("errors.levelFallback"))}
            </Badge>
            <Link
              to="/issues/$issueId"
              params={{ issueId: error.issue_id }}
              search={{ projectId, eventId: error.event_id }}
              className="min-w-0 flex-1 truncate text-foreground hover:text-link"
            >
              {error.title}
            </Link>
            <span className="shrink-0 font-mono text-muted-foreground">
              {formatTime(error.timestamp, i18n.language)}
            </span>
            <span className="w-24 shrink-0 truncate text-end font-mono text-muted-foreground">
              {optText(error.transaction, t("errors.noTransaction"))}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

export function TraceView({
  trace,
  projectId,
}: {
  readonly trace: TraceResponse
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("traces")
  const nodes = layoutTrace(trace.spans, trace.errors)
  const starts = trace.spans.map((span) => span.start_timestamp)
  const ends = trace.spans.map((span) => span.end_timestamp)
  const minStart = starts.length === 0 ? 0 : Math.min(...starts)
  const maxEnd = ends.length === 0 ? minStart : Math.max(...ends)
  const totalMs = durationMs(minStart, maxEnd)
  const timelineMs = Math.max(totalMs, 1)
  const rootNames = [...new Set(trace.spans.filter((span) => span.is_transaction).map(spanLabel))]

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{rootNames[0] ?? trace.trace_id}</CardTitle>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="font-mono">{trace.trace_id}</span>
            <span>{t("summary.spans", { count: trace.spans.length })}</span>
            <span>{t("summary.errors", { count: trace.errors.length })}</span>
            <span>
              {t("summary.duration", { duration: formatDuration(totalMs, i18n.language) })}
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {nodes.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("empty.spans")}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {nodes.map(({ span, depth, errors }) => {
                const start = durationMs(minStart, span.start_timestamp)
                const duration = durationMs(span.start_timestamp, span.end_timestamp)
                const left = (start / timelineMs) * 100
                const width = Math.max((duration / timelineMs) * 100, 1)
                const status = spanStatus(span)
                const failed = status !== undefined && status !== "ok" && status !== "cancelled"
                return (
                  <div
                    key={span.span_id}
                    className="rounded-md border bg-surface px-3 py-2"
                    data-transaction={span.is_transaction || undefined}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex min-w-0 flex-1 items-center gap-2"
                        style={{ paddingInlineStart: `${depth * 16}px` }}
                      >
                        <Badge variant={span.is_transaction ? "secondary" : "outline"}>
                          {span.is_transaction
                            ? t("span.transaction")
                            : optText(span.op, t("span.defaultOp"))}
                        </Badge>
                        <span className="truncate text-xs text-foreground" title={spanLabel(span)}>
                          {spanLabel(span)}
                        </span>
                        {status !== undefined && (
                          <Badge variant={failed ? "destructive" : "default"}>{status}</Badge>
                        )}
                        {errors.length > 0 && (
                          <Badge variant="destructive">
                            {t("span.errors", { count: errors.length })}
                          </Badge>
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {formatDuration(duration, i18n.language)}
                      </span>
                    </div>
                    <div className="relative mt-1.5 h-2 overflow-hidden rounded-sm bg-neutral-muted">
                      <div
                        className={
                          failed
                            ? "absolute h-full rounded-sm bg-destructive"
                            : "absolute h-full rounded-sm bg-primary"
                        }
                        style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                      />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-3 font-mono text-micro text-muted-foreground">
                      <span>{span.span_id}</span>
                      {Option.isSome(span.parent_span_id) && (
                        <span>{t("span.parent", { id: span.parent_span_id.value })}</span>
                      )}
                      {Option.isSome(span.release) && (
                        <span>{t("span.release", { release: span.release.value })}</span>
                      )}
                      {Option.isSome(span.environment) && (
                        <span>
                          {t("span.environment", { environment: span.environment.value })}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          <ErrorList errors={trace.errors} projectId={projectId} />
        </CardContent>
      </Card>
    </div>
  )
}
