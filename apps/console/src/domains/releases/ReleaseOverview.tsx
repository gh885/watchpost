import { IconChevron } from "@sentry/icons/chevron"
import { IconInfo } from "@sentry/icons/info"
import { Link } from "@tanstack/react-router"
import type { Issue, ReleaseDeploy, ReleaseSummary } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { relativeTime, semver, shortDate } from "#/domains/releases/format.ts"
import { useRelease, useReleaseDeploys, useReleaseIssues } from "#/domains/releases/queries.ts"
import type { IssueStatus } from "#/shared/api/client.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { Button, buttonVariants, Skeleton } from "@/index.ts"

const CELL = "px-3 py-2 text-left text-sm font-normal"
const HEAD = "border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground"

function DisabledFilter({ label }: { readonly label: string }) {
  return (
    <Button variant="outline" size="lg" disabled>
      {label}
      <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
    </Button>
  )
}

function FilterButton({
  label,
  active,
  onClick,
}: {
  readonly label: string
  readonly active: boolean
  readonly onClick: () => void
}) {
  return (
    <Button size="sm" variant={active ? "default" : "outline"} onClick={onClick}>
      {label}
    </Button>
  )
}

function MetricRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <tr className="border-t">
      <td className={CELL}>{label}</td>
      <td className={`${CELL} text-muted-foreground`}>{value}</td>
      <td className={`${CELL} text-muted-foreground`}>{value}</td>
      <td className={`${CELL} text-muted-foreground`}>{value}</td>
    </tr>
  )
}

function DetailRow({ label, value }: { readonly label: string; readonly value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right">{value}</dd>
    </div>
  )
}

function IssueRow({ issue }: { readonly issue: Issue }) {
  const { t, i18n } = useTranslation("releases")
  const number = numberFormat(i18n.language)
  const notAvailable = t("metrics.notAvailable")
  return (
    <tr className="border-b last:border-b-0">
      <td className={CELL}>
        <Link
          to="/issues/$issueId"
          params={{ issueId: issue.id }}
          className="block max-w-96 truncate hover:underline"
        >
          {issue.title}
        </Link>
      </td>
      <td className={CELL}>{relativeTime(issue.last_seen, i18n.language)}</td>
      <td className={CELL}>{number.format(issue.count)}</td>
      <td className={CELL}>{number.format(Option.getOrElse(issue.user_count, () => 0))}</td>
      <td className={CELL}>{Option.getOrElse(issue.assignee_id, () => notAvailable)}</td>
    </tr>
  )
}

function IssuesTable({ issues }: { readonly issues: readonly Issue[] }) {
  const { t } = useTranslation("releases")
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={HEAD}>{t("detail.issues.issue")}</th>
          <th className={HEAD}>{t("detail.issues.lastSeen")}</th>
          <th className={HEAD}>{t("detail.issues.events")}</th>
          <th className={HEAD}>{t("detail.issues.users")}</th>
          <th className={HEAD}>{t("detail.issues.assignee")}</th>
        </tr>
      </thead>
      <tbody>
        {issues.map((issue) => (
          <IssueRow key={issue.id} issue={issue} />
        ))}
      </tbody>
    </table>
  )
}

function IssuesBody({
  projectId,
  version,
  status,
}: {
  readonly projectId: string | undefined
  readonly version: string
  readonly status: IssueStatus | undefined
}) {
  const { t } = useTranslation("releases")
  const issues = useReleaseIssues(projectId, version, status)
  if (issues.isPending) {
    return (
      <div className="flex flex-col gap-2 p-4">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
      </div>
    )
  }
  if (issues.isError) {
    return (
      <div className="p-4">
        <QueryState
          pending={false}
          error={issues.error}
          onRetry={() => {
            void issues.refetch()
          }}
        />
      </div>
    )
  }
  if (issues.data.issues.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t("detail.noIssues")}</p>
    )
  }
  return <IssuesTable issues={issues.data.issues} />
}

function IssueFilterBar({
  version,
  status,
  onStatusChange,
}: {
  readonly version: string
  readonly status: IssueStatus | undefined
  readonly onStatusChange: (status: IssueStatus | undefined) => void
}) {
  const { t } = useTranslation("releases")
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterButton
        label={t("detail.issueFilters.all")}
        active={status === undefined}
        onClick={() => {
          onStatusChange(undefined)
        }}
      />
      <FilterButton
        label={t("detail.issueFilters.unresolved")}
        active={status === "unresolved"}
        onClick={() => {
          onStatusChange("unresolved")
        }}
      />
      <FilterButton
        label={t("detail.issueFilters.resolved")}
        active={status === "resolved"}
        onClick={() => {
          onStatusChange("resolved")
        }}
      />
      <FilterButton
        label={t("detail.issueFilters.ignored")}
        active={status === "ignored"}
        onClick={() => {
          onStatusChange("ignored")
        }}
      />
      <Link
        to="/issues"
        search={{ release: version }}
        className={buttonVariants({ variant: "outline", size: "sm", className: "ml-auto" })}
      >
        {t("detail.openInIssues")}
      </Link>
    </div>
  )
}

function ReleaseIssuesCard({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined)
  return (
    <>
      <IssueFilterBar version={version} status={status} onStatusChange={setStatus} />
      <div className="overflow-hidden rounded-md border bg-card">
        <IssuesBody projectId={projectId} version={version} status={status} />
      </div>
    </>
  )
}

function ReleaseMetrics() {
  const { t } = useTranslation("releases")
  const notAvailable = t("metrics.notAvailable")
  return (
    <>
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
      <div className="overflow-hidden rounded-md border bg-card">
        <table className="w-full">
          <thead>
            <tr>
              <th className={HEAD}>{t("detail.metrics.description")}</th>
              <th className={HEAD}>{t("detail.metrics.allReleases")}</th>
              <th className={HEAD}>{t("detail.metrics.thisRelease")}</th>
              <th className={HEAD}>{t("detail.metrics.change")}</th>
            </tr>
          </thead>
          <tbody>
            <MetricRow label={t("detail.metrics.failureRate")} value={notAvailable} />
            <MetricRow label={t("detail.metrics.errorCount")} value={notAvailable} />
            <MetricRow label={t("detail.metrics.transactionCount")} value={notAvailable} />
          </tbody>
        </table>
      </div>
    </>
  )
}

function DeployName({ name }: { readonly name: string | undefined }) {
  return name === undefined ? null : (
    <span className="truncate text-xs text-muted-foreground">{name}</span>
  )
}

function DeployItem({ deploy }: { readonly deploy: ReleaseDeploy }) {
  const { i18n } = useTranslation("releases")
  return (
    <li className="flex flex-col gap-0.5 px-4 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{deploy.environment}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {relativeTime(deploy.date_finished, i18n.language)}
        </span>
      </div>
      <DeployName name={Option.getOrUndefined(deploy.name)} />
    </li>
  )
}

function ReleaseDeploysCard({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t } = useTranslation("releases")
  const deploys = useReleaseDeploys(projectId, version)
  const list = deploys.data?.deploys ?? []
  if (list.length === 0) return null
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <p className="border-b px-4 py-3 text-sm font-medium">{t("detail.deploys.title")}</p>
      <ul className="flex flex-col divide-y text-sm">
        {list.map((deploy) => (
          <DeployItem key={deploy.id} deploy={deploy} />
        ))}
      </ul>
    </div>
  )
}

function LastDeploy({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t, i18n } = useTranslation("releases")
  const notAvailable = t("metrics.notAvailable")
  const deploys = useReleaseDeploys(projectId, version)
  const latest = deploys.data?.deploys[0]
  const value =
    latest === undefined
      ? notAvailable
      : `${latest.environment} · ${relativeTime(latest.date_finished, i18n.language)}`
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t("detail.lastDeploy")}</span>
      <span className="text-sm text-muted-foreground">{value}</span>
      <DeployName name={latest === undefined ? undefined : Option.getOrUndefined(latest.name)} />
    </div>
  )
}

const relativeOr = (seconds: number | undefined, language: string, fallback: string): string =>
  seconds === undefined ? fallback : relativeTime(seconds, language)

const dateOr = (seconds: number | undefined, language: string, fallback: string): string =>
  seconds === undefined ? fallback : shortDate(seconds, language)

const releasedAtOf = (release: ReleaseSummary | undefined): number | undefined =>
  release === undefined ? undefined : Option.getOrUndefined(release.released_at)

function SemverValue({ version }: { readonly version: string }) {
  const { t } = useTranslation("releases")
  return semver(version) ? t("detail.yes") : t("detail.no")
}

function SourceMapsLink({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const { t } = useTranslation("releases")
  return (
    <Link
      to="/settings/projects/$projectId/source-maps"
      params={{ projectId: projectId ?? "" }}
      search={{ query: version }}
      className="hover:underline"
    >
      {t("detail.sourceMapsLink")}
    </Link>
  )
}

function ReleaseMetadataCard({
  projectId,
  version,
  release,
}: {
  readonly projectId: string | undefined
  readonly version: string
  readonly release: ReleaseSummary | undefined
}) {
  const { t, i18n } = useTranslation("releases")
  const notAvailable = t("metrics.notAvailable")
  const language = i18n.language
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <p className="border-b px-4 py-3 text-sm font-medium">{t("detail.projectRelease")}</p>
      <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
        <DetailRow
          label={t("detail.created")}
          value={dateOr(release?.created_at, language, notAvailable)}
        />
        <DetailRow
          label={t("detail.finalized")}
          value={dateOr(releasedAtOf(release), language, notAvailable)}
        />
        <DetailRow label={t("detail.version")} value={version} />
        <DetailRow label={t("detail.semver")} value={<SemverValue version={version} />} />
        <DetailRow label={t("detail.package")} value={notAvailable} />
        <DetailRow
          label={t("detail.firstActivity")}
          value={relativeOr(release?.first_seen, language, notAvailable)}
        />
        <DetailRow
          label={t("detail.lastActivity")}
          value={relativeOr(release?.last_seen, language, notAvailable)}
        />
        <DetailRow
          label={t("detail.sourceMaps")}
          value={<SourceMapsLink projectId={projectId} version={version} />}
        />
      </dl>
    </div>
  )
}

function ReleaseSidebar({
  projectId,
  version,
  release,
}: {
  readonly projectId: string | undefined
  readonly version: string
  readonly release: ReleaseSummary | undefined
}) {
  const { t, i18n } = useTranslation("releases")
  const notAvailable = t("metrics.notAvailable")
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("detail.dateCreated")}</span>
        <span className="text-sm text-muted-foreground">
          {relativeOr(release?.created_at, i18n.language, notAvailable)}
        </span>
      </div>
      <LastDeploy projectId={projectId} version={version} />
      <ReleaseMetadataCard projectId={projectId} version={version} release={release} />
      <ReleaseDeploysCard projectId={projectId} version={version} />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("detail.sdkVersions")}</span>
        <span className="text-sm text-muted-foreground">{notAvailable}</span>
      </div>
    </div>
  )
}

export function ReleaseOverview({
  projectId,
  version,
}: {
  readonly projectId: string | undefined
  readonly version: string
}) {
  const release = useRelease(projectId, version)
  return (
    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-4">
      <div className="flex min-w-0 flex-col gap-3 lg:col-span-3">
        <ReleaseMetrics />
        <ReleaseIssuesCard projectId={projectId} version={version} />
      </div>
      <ReleaseSidebar projectId={projectId} version={version} release={release.data} />
    </div>
  )
}
