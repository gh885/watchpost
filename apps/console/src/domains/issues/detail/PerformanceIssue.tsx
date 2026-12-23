import { useInfiniteQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { Issue, IssueOccurrence, OrganizationId, ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { EventTracePreview } from "#/domains/events/detail/TracePreview.tsx"
import { issueQueries, type IssueDetailFilters } from "#/domains/issues/queries.ts"
import { parseSpanId } from "#/shared/api/ids.ts"
import { formatUtcDateTime, numberFormat } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import { LoadMoreButton, QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { buttonVariants } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

function EvidenceSection({
  issue,
  projectId,
  filters,
}: {
  readonly issue: Issue
  readonly projectId: ProjectId
  readonly filters: IssueDetailFilters
}) {
  const { t, i18n } = useTranslation("issues")
  const subtitle = Option.getOrUndefined(issue.subtitle)
  const evidence = Option.getOrElse(issue.evidence_display, () => [])
  const data = Option.getOrUndefined(issue.evidence_data)
  const extras =
    data === undefined
      ? []
      : [
          data.repeating_spans === undefined
            ? undefined
            : {
                key: "repeatingSpans",
                label: t("detail.performance.repeatingSpans"),
                value: data.repeating_spans,
              },
          data.num_repeating_spans === undefined
            ? undefined
            : {
                key: "numRepeatingSpans",
                label: t("detail.performance.numRepeatingSpans"),
                value: String(data.num_repeating_spans),
              },
          data.slow_span_duration === undefined
            ? undefined
            : {
                key: "slowSpanDuration",
                label: t("detail.performance.slowSpanDuration"),
                value: `${numberFormat(i18n.language, { maximumFractionDigits: 2 }).format(data.slow_span_duration)} ms`,
              },
          data.transaction_duration === undefined
            ? undefined
            : {
                key: "transactionDuration",
                label: t("detail.performance.transactionDuration"),
                value: `${numberFormat(i18n.language, { maximumFractionDigits: 2 }).format(data.transaction_duration)} ms`,
              },
          data.fcp === undefined
            ? undefined
            : {
                key: "fcp",
                label: t("detail.performance.fcp"),
                value: `${numberFormat(i18n.language, { maximumFractionDigits: 2 }).format(data.fcp)} ms`,
              },
        ].filter((item): item is NonNullable<typeof item> => item !== undefined)
  const evidenceLabel = (name: string): string =>
    name === "Offending Spans" ? t("detail.performance.offendingSpans") : name
  const rows = [
    ...evidence.map((item) => ({
      key: `${item.name}:${item.value}`,
      label: evidenceLabel(item.name),
      value: item.value,
      important: item.important,
    })),
    ...extras.map((item) => ({
      key: item.key,
      label: item.label,
      value: item.value,
      important: false,
    })),
  ]
  return (
    <section className="overflow-hidden rounded-md border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5">
        <h2 className="text-sm font-medium text-foreground">{t("detail.performance.evidence")}</h2>
        {data !== undefined && (
          <Link
            to="/performance/summary"
            search={compact({
              projectId,
              transaction: data.transaction_name,
              environment: filters.environment,
            })}
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: "outline", size: "xs" })}
          >
            {t("detail.performance.viewTransaction")}
          </Link>
        )}
      </header>
      <div className="flex flex-col gap-3 px-3 py-3">
        {subtitle !== undefined && (
          <p className="font-mono text-xs break-all text-foreground">{subtitle}</p>
        )}
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("detail.performance.noEvidence")}</p>
        ) : (
          <dl className="console-performance-evidence-grid">
            {rows.map((row) => (
              <div key={row.key} className="contents">
                <dt className="font-medium text-muted-foreground">{row.label}</dt>
                <dd
                  className={
                    row.important
                      ? "min-w-0 font-medium break-all text-foreground"
                      : "min-w-0 break-all text-foreground"
                  }
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  )
}

function OccurrencesTable({
  projectId,
  occurrences,
}: {
  readonly projectId: ProjectId
  readonly occurrences: readonly IssueOccurrence[]
}) {
  const { t, i18n } = useTranslation("issues")
  return (
    <Table data-density="compact">
      <TableHeader>
        <TableRow>
          <TableHead>{t("detail.performance.columns.time")}</TableHead>
          <TableHead>{t("detail.performance.columns.subtitle")}</TableHead>
          <TableHead>{t("detail.performance.columns.environment")}</TableHead>
          <TableHead>{t("detail.performance.columns.release")}</TableHead>
          <TableHead>{t("detail.performance.columns.trace")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {occurrences.map((occurrence) => (
          <TableRow key={occurrence.id}>
            <TableCell>
              <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {formatUtcDateTime(occurrence.timestamp, i18n.language)}
              </span>
            </TableCell>
            <TableCell className="max-w-0 truncate" title={occurrence.subtitle}>
              {occurrence.subtitle}
            </TableCell>
            <TableCell>
              <span className="text-xs text-muted-foreground">
                {Option.getOrElse(occurrence.environment, () => "—")}
              </span>
            </TableCell>
            <TableCell>
              <span className="text-xs text-muted-foreground">
                {Option.getOrElse(occurrence.release, () => "—")}
              </span>
            </TableCell>
            <TableCell>
              <Link
                to="/traces/$traceId"
                params={{ traceId: occurrence.trace_id }}
                search={{ projectId }}
                className="font-mono text-xs text-link hover:underline"
                title={occurrence.trace_id}
              >
                {occurrence.trace_id.slice(0, 8)}
              </Link>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function PerformanceIssueBody({
  organizationId,
  projectId,
  projectSlugs,
  issue,
  filters,
}: {
  readonly organizationId: OrganizationId | undefined
  readonly projectId: ProjectId
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly issue: Issue
  readonly filters: IssueDetailFilters
}) {
  const { t } = useTranslation("issues")
  const occurrences = useInfiniteQuery(issueQueries.occurrences(projectId, issue.id, filters))
  const items = occurrences.data?.pages.flatMap((page) => page.occurrences) ?? []
  const latest = items[0]
  const latestSpanId = Option.flatMap(
    Option.fromUndefinedOr(latest?.evidence_data.offender_span_ids[0]),
    (value) => {
      const parsed = parseSpanId(value)
      return parsed === false ? Option.none() : Option.some(parsed)
    },
  )
  return (
    <div className="mt-3 flex flex-col gap-3">
      <EvidenceSection issue={issue} projectId={projectId} filters={filters} />
      {latest !== undefined && organizationId !== undefined && (
        <EventTracePreview
          organizationId={organizationId}
          traceId={latest.trace_id}
          projectId={projectId}
          projectSlugs={projectSlugs}
          eventId={latest.event_id}
          spanId={latestSpanId}
        />
      )}
      <section id="performance-occurrences" className="overflow-hidden rounded-md border bg-card">
        <header className="flex items-center justify-between border-b px-3 py-2.5">
          <h2 className="text-sm font-medium text-foreground">
            {t("detail.performance.occurrences")}
          </h2>
          <span className="text-xs text-muted-foreground">
            {t("detail.performance.occurrenceCount", { count: issue.count })}
          </span>
        </header>
        {occurrences.isPending ? (
          <QueryPendingSkeleton />
        ) : occurrences.isLoadingError ? (
          <QueryError
            onRetry={() => {
              void occurrences.refetch()
            }}
          />
        ) : items.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("detail.performance.noOccurrences")}</EmptyTitle>
              <EmptyDescription>
                {t("detail.performance.noOccurrencesDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <OccurrencesTable projectId={projectId} occurrences={items} />
            <div className="p-3">
              <LoadMoreButton query={occurrences} label={t("detail.performance.loadMore")} />
            </div>
          </>
        )}
      </section>
    </div>
  )
}
