import { IconChevron } from "@sentry/icons/chevron"
import { IconInfo } from "@sentry/icons/info"
import { Link } from "@tanstack/react-router"
import type { ReleaseSummary } from "@watchpost/contract"
import { Option } from "effect"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

import type { IssueStatus } from "#/shared/api/client.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import { formatRelativeTime, formatShortDate } from "#/shared/lib/time.ts"
import { Button, buttonVariants } from "@/index.ts"

import { semver } from "./format.ts"
import { useReleaseDeploys, useReleaseIssues } from "./queries.ts"
import {
  RELEASE_CELL,
  RELEASE_CELL_MUTED,
  ReleaseQueryTable,
  ReleaseTableCard,
} from "./ReleaseTableCard.tsx"

type ReleaseTarget = { readonly projectId: string | undefined; readonly version: string }

export const DisabledFilter = ({ label }: { readonly label: string }) => (
  <Button variant="outline" size="lg" disabled>
    {label}
    <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
  </Button>
)

function ReleaseIssuesSection({ projectId, version }: ReleaseTarget) {
  const { t, i18n } = useTranslation("releases")
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined)
  const issues = useReleaseIssues(projectId, version, status)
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
          search={{ release: version }}
          className={buttonVariants({ variant: "outline", size: "sm", className: "ml-auto" })}
        >
          {t("detail.openInIssues")}
        </Link>
      </div>
      <ReleaseQueryTable
        query={issues}
        select={(data) => data.issues}
        emptyTitle={t("detail.noIssues")}
        headers={[
          t("detail.issues.issue"),
          t("detail.issues.lastSeen"),
          t("detail.issues.events"),
          t("detail.issues.users"),
          t("detail.issues.assignee"),
        ]}
        renderRow={(issue) => (
          <tr key={issue.id} className="border-b last:border-b-0">
            <td className={RELEASE_CELL}>
              <Link
                to="/issues/$issueId"
                params={{ issueId: issue.id }}
                className="block max-w-96 truncate hover:underline"
              >
                {issue.title}
              </Link>
            </td>
            <td className={RELEASE_CELL}>
              {formatRelativeTime(issue.last_seen, i18n.language, "short")}
            </td>
            <td className={RELEASE_CELL}>{fmt.format(issue.count)}</td>
            <td className={RELEASE_CELL}>
              {fmt.format(Option.getOrElse(issue.user_count, () => 0))}
            </td>
            <td className={RELEASE_CELL}>
              {Option.getOrElse(issue.assignee_id, () => t("metrics.notAvailable"))}
            </td>
          </tr>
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
  const deploys = useReleaseDeploys(projectId, version).data?.deploys ?? []
  const latest = deploys[0]
  const rel = (s: number | undefined) =>
    s === undefined ? na : formatRelativeTime(s, lang, "short")
  const date = (s: number | undefined) => (s === undefined ? na : formatShortDate(s, lang))
  const details: readonly (readonly [string, ReactNode])[] = [
    [t("detail.created"), date(release?.created_at)],
    [t("detail.finalized"), date(release && Option.getOrUndefined(release.released_at))],
    [t("detail.version"), version],
    [t("detail.semver"), semver(version) ? t("detail.yes") : t("detail.no")],
    [t("detail.package"), na],
    [t("detail.firstActivity"), rel(release?.first_seen)],
    [t("detail.lastActivity"), rel(release?.last_seen)],
    [
      t("detail.sourceMaps"),
      <Link
        key="source-maps"
        to="/settings/projects/$projectId/source-maps"
        params={{ projectId: projectId ?? "" }}
        search={{ query: version }}
        className="hover:underline"
      >
        {t("detail.sourceMapsLink")}
      </Link>,
    ],
  ]

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {[
        [t("detail.dateCreated"), rel(release?.created_at), undefined] as const,
        [
          t("detail.lastDeploy"),
          latest
            ? `${latest.environment} · ${formatRelativeTime(latest.date_finished, lang, "short")}`
            : na,
          latest && Option.getOrUndefined(latest.name),
        ] as const,
      ].map(([label, value, subtitle]) => (
        <div key={label} className="flex flex-col gap-1">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-sm text-muted-foreground">{value}</span>
          {subtitle !== undefined && (
            <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
          )}
        </div>
      ))}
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
      {deploys.length > 0 && (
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
  readonly projectId: string | undefined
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
            <tr key={label} className="border-t">
              <td className={RELEASE_CELL}>{label}</td>
              <td className={RELEASE_CELL_MUTED}>{na}</td>
              <td className={RELEASE_CELL_MUTED}>{na}</td>
              <td className={RELEASE_CELL_MUTED}>{na}</td>
            </tr>
          ))}
        </ReleaseTableCard>
        <ReleaseIssuesSection projectId={projectId} version={version} />
      </div>
      <ReleaseSidebar projectId={projectId} version={version} release={release} />
    </div>
  )
}
