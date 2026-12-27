import { IconClose } from "@sentry/icons/close"
import { Link } from "@tanstack/react-router"
import type { ProjectId, TraceError, TraceSpan } from "@watchpost/contract"
import { Option } from "effect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { formatDurationColumn } from "#/domains/traces/format.ts"
import { formatUtcDateTime } from "#/shared/format.ts"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx"

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  )
}

const valueOrDash = (value: Option.Option<string>): string => Option.getOrElse(value, () => "—")

export function SpanDetails({
  span,
  errors,
  projectSlugs,
  onClose,
}: {
  readonly span: TraceSpan
  readonly errors: readonly TraceError[]
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly onClose: () => void
}) {
  const { t, i18n } = useTranslation("traces")
  const tags = Object.entries(span.tags)
  const measurements = Object.entries(span.measurements)
  const status = Option.getOrUndefined(span.status)
  const failed = status !== undefined && status !== "ok" && status !== "cancelled"
  const spanProject = projectSlugs?.get(span.project_id) ?? span.project_id
  return (
    <Card size="sm" className="w-full shrink-0 xl:w-96">
      <CardHeader>
        <CardDescription className="font-medium uppercase">
          {Option.getOrElse(span.op, () => t("detail.span"))}
        </CardDescription>
        <CardTitle className="font-sans text-sm leading-snug break-words">
          {Option.getOrElse(span.description, () => span.span_id)}
        </CardTitle>
        <CardAction>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("detail.closeDetails")}
            onClick={onClose}
          >
            <IconClose aria-hidden="true" size="xs" />
          </Button>
        </CardAction>
        {status !== undefined && (
          <div className="pt-0.5">
            <Badge variant={failed ? "destructive" : "outline"}>{status}</Badge>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="console-span-details-grid">
          <Field label={t("detail.metadata.project")}>
            <span className="font-mono">{spanProject}</span>
          </Field>
          <Field label={t("detail.spanId")}>
            <span className="font-mono">{span.span_id}</span>
          </Field>
          {Option.isSome(span.parent_span_id) && (
            <Field label={t("detail.parentSpanId")}>
              <span className="font-mono">{span.parent_span_id.value}</span>
            </Field>
          )}
          <Field label={t("detail.start")}>
            {formatUtcDateTime(span.start_timestamp, i18n.language)}
          </Field>
          <Field label={t("detail.end")}>
            {formatUtcDateTime(span.end_timestamp, i18n.language)}
          </Field>
          <Field label={t("columns.duration")}>
            {formatDurationColumn(
              (span.end_timestamp - span.start_timestamp) * 1000,
              i18n.language,
            )}
          </Field>
          <Field label={t("detail.eventId")}>
            <span className="font-mono">{span.transaction_event_id}</span>
          </Field>
          <Field label={t("detail.metadata.release")}>{valueOrDash(span.release)}</Field>
          <Field label={t("detail.metadata.environment")}>{valueOrDash(span.environment)}</Field>
        </dl>
        {tags.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground uppercase">
              {t("detail.tags")}
            </h3>
            <dl className="console-span-details-grid">
              {tags.map(([key, value]) => (
                <Field key={key} label={key}>
                  <span className="font-mono">{value}</span>
                </Field>
              ))}
            </dl>
          </section>
        )}
        {measurements.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground uppercase">
              {t("detail.measurements")}
            </h3>
            <dl className="console-span-details-grid">
              {measurements.map(([key, value]) => (
                <Field key={key} label={key}>
                  <span className="font-mono tabular-nums">{value}</span>
                </Field>
              ))}
            </dl>
          </section>
        )}
        {errors.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground uppercase">
              {t("errors.title", { count: errors.length })}
            </h3>
            <ul className="flex flex-col gap-1.5">
              {errors.map((error) => (
                <li key={error.event_id}>
                  <Link
                    to="/issues/$issueId"
                    params={{ issueId: error.issue_id }}
                    search={{ projectId: error.project_id, eventId: error.event_id }}
                    className="line-clamp-2 text-xs text-link hover:underline"
                  >
                    {error.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  )
}
