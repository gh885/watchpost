import { IconInfo } from "@sentry/icons/info"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { IssueStatus, ProjectId, ReleaseSummary } from "@watchpost/contract"
import { Option } from "effect"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import validSemver from "semver/functions/valid"

import { formatRelativeTime, formatShortDateTime, numberFormat } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Button, buttonVariants } from "@/components/ui/button.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { TableCell, TableRow } from "@/components/ui/table.tsx"

import { releaseQueries } from "./queries.ts"
import { DisabledFilter, ReleaseQueryTable, ReleaseTableCard } from "./ReleaseTableCard.tsx"

type ReleaseTarget = { readonly projectId: ProjectId | undefined; readonly version: string }

function ReleaseIssuesSection({ projectId, version }: ReleaseTarget) {
  const { t, i18n } = useTranslation("releases")
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined)
  const issues = useQuery({
    ...releaseQueries.issues(projectId, version, status),
    select: (data) => data.issues,
  })
  const fmt = numberFormat(i18n.language)
  const filters: readonly (readonly [IssueStatus | undefined, string])[] = [
    [undefined, t("detail.issueFilters.all")],
    ["unresolved", t("detail.issueFilters.unresolved")],
    ["resolved", t("detail.issueFilters.resolved")],
    ["ignored", t("detail.issueFilters.ignored")],
  ]

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {filters.map(([value, label]) => (
          <Button
            key={value ?? "all"}
            size="sm"
            variant={status === value ? "default" : "outline"}
            onClick={() => {
              setStatus(value)
            }}
          >
            {label}
          </Button>
        ))}
        <Link
          to="/issues"
          search={compact({ projectId, release: version })}
          className={buttonVariants({ variant: "outline", size: "sm", className: "ml-auto" })}
        >
          {t("detail.openInIssues")}
        </Link>
      </div>
      <ReleaseQueryTable
        query={issues}
        emptyTitle={t("detail.noIssues")}
        headers={[
          t("detail.issues.issue"),
          t("detail.issues.lastSeen"),
          t("detail.issues.events"),
          t("detail.issues.users"),
          t("detail.issues.assignee"),
        ]}
        renderRow={(issue) => (
          <TableRow key={issue.id}>
            <TableCell>
              <Link
                to="/issues/$issueId"
                params={{ issueId: issue.id }}
                search={compact({ projectId })}
                className="block max-w-96 truncate hover:underline"
              >
                {issue.title}
              </Link>
            </TableCell>
            <TableCell>{formatRelativeTime(issue.last_seen, i18n.language, "short")}</TableCell>
            <TableCell className="tabular-nums">{fmt.format(issue.count)}</TableCell>
            <TableCell className="tabular-nums">
              {fmt.format(Option.getOrElse(issue.user_count, () => 0))}
            </TableCell>
            <TableCell>
              {Option.getOrElse(issue.assignee_id, () => t("metrics.notAvailable"))}
            </TableCell>
          </TableRow>
        )}
      />
    </>
  )
}

function ReleaseSidebar({
  projectId,
  version,
  release,
}: ReleaseTarget & { readonly release: ReleaseSummary | undefined }) {
  const { t, i18n } = useTranslation("releases")
  const na = t("metrics.notAvailable")
  const lang = i18n.language
  const deployQuery = useQuery({
    ...releaseQueries.deploys(projectId, version),
    select: (data) => data.deploys,
  })
  const deploys = deployQuery.data
  const latest = deploys?.[0]
  const rel = (s: number | undefined) =>
    s === undefined ? na : formatRelativeTime(s, lang, "short")
  const date = (s: number | undefined) => (s === undefined ? na : formatShortDateTime(s, lang))
  const details: readonly (readonly [string, ReactNode])[] = [
    [t("detail.created"), date(release?.created_at)],
    [t("detail.finalized"), date(release && Option.getOrUndefined(release.released_at))],
    [t("detail.version"), version],
    [t("detail.semver"), validSemver(version.trim()) !== null ? t("detail.yes") : t("detail.no")],
    [t("detail.package"), na],
    [t("detail.firstActivity"), rel(release?.first_seen)],
    [t("detail.lastActivity"), rel(release?.last_seen)],
    [
      t("detail.sourceMaps"),
      projectId === undefined ? (
        na
      ) : (
        <Link
          key="source-maps"
          to="/settings/projects/$projectId/source-maps"
          params={{ projectId }}
          search={{ query: version }}
          className="hover:underline"
        >
          {t("detail.sourceMapsLink")}
        </Link>
      ),
    ],
  ]

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("detail.dateCreated")}</span>
        <span className="text-sm text-muted-foreground">{rel(release?.created_at)}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("detail.lastDeploy")}</span>
        {deployQuery.isEnabled && (
          <QueryFallback query={deployQuery} pendingFallback={<Skeleton className="h-5 w-2/3" />} />
        )}
        {deployQuery.isRefetchError && <RefetchErrorBanner onRetry={deployQuery.refetch} />}
        {(deploys !== undefined || !deployQuery.isEnabled) && (
          <span className="text-sm text-muted-foreground">
            {latest ? `${latest.environment} · ${rel(latest.date_finished)}` : na}
          </span>
        )}
        {latest && Option.isSome(latest.name) && (
          <span className="truncate text-xs text-muted-foreground">{latest.name.value}</span>
        )}
      </div>
      <div className="overflow-hidden rounded-md border bg-card">
        <p className="border-b px-4 py-3 text-sm font-medium">{t("detail.projectRelease")}</p>
        <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 truncate text-right">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {latest && (
        <div className="overflow-hidden rounded-md border bg-card">
          <p className="border-b px-4 py-3 text-sm font-medium">{t("detail.deploys.title")}</p>
          <ul className="flex flex-col divide-y text-sm">
            {deploys.map((deploy) => {
              const name = Option.getOrUndefined(deploy.name)
              return (
                <li key={deploy.id} className="flex flex-col gap-0.5 px-4 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{deploy.environment}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatRelativeTime(deploy.date_finished, lang, "short")}
                    </span>
                  </div>
                  {name !== undefined && (
                    <span className="truncate text-xs text-muted-foreground">{name}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("detail.sdkVersions")}</span>
        <span className="text-sm text-muted-foreground">{na}</span>
      </div>
    </div>
  )
}

export function ReleaseOverview({
  projectId,
  version,
  release,
}: {
  readonly projectId: ProjectId | undefined
  readonly version: string
  readonly release: ReleaseSummary | undefined
}) {
  const { t } = useTranslation("releases")
  const na = t("metrics.notAvailable")
  return (
    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-4">
      <div className="flex min-w-0 flex-col gap-3 lg:col-span-3">
        <div className="flex flex-wrap items-center gap-2">
          <DisabledFilter label={t("detail.allEnvironments")} />
          <DisabledFilter label={t("detail.entireReleasePeriod")} />
        </div>
        <div className="flex h-64 items-center justify-center rounded-md border bg-card">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <IconInfo aria-hidden="true" className="size-4" />
            {t("detail.healthUnavailable")}
          </span>
        </div>
        <ReleaseTableCard
          headers={[
            t("detail.metrics.description"),
            t("detail.metrics.allReleases"),
            t("detail.metrics.thisRelease"),
            t("detail.metrics.change"),
          ]}
        >
          {[
            t("detail.metrics.failureRate"),
            t("detail.metrics.errorCount"),
            t("detail.metrics.transactionCount"),
          ].map((label) => (
            <TableRow key={label}>
              <TableCell>{label}</TableCell>
              <TableCell data-tone="muted">{na}</TableCell>
              <TableCell data-tone="muted">{na}</TableCell>
              <TableCell data-tone="muted">{na}</TableCell>
            </TableRow>
          ))}
        </ReleaseTableCard>
        <ReleaseIssuesSection projectId={projectId} version={version} />
      </div>
      <ReleaseSidebar projectId={projectId} version={version} release={release} />
    </div>
  )
}
