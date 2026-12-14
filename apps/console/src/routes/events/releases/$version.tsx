import { IconChevron } from "@sentry/icons/chevron"
import { IconCommit } from "@sentry/icons/commit"
import { IconInfo } from "@sentry/icons/info"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { relativeTime, semver, shortDate } from "#/domains/releases/format.ts"
import { useRelease, useReleaseIssues } from "#/domains/releases/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import type { IssueStatus } from "#/shared/api/client.ts"
import { numberFormat } from "#/shared/lib/intl.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { Badge, Button, buttonVariants, Skeleton, Tabs, TabsList, TabsTrigger } from "@/index.ts"

export const Route = createFileRoute("/events/releases/$version")({
  validateSearch: (search: Record<string, unknown>) =>
    typeof search.projectId === "string" ? { projectId: search.projectId } : {},
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "releases:title") }],
  }),
  component: ReleaseDetailRoute,
})

const CELL = "px-3 py-2 text-left text-sm font-normal"
const HEAD = "border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground"

function ReleaseDetailRoute() {
  const { version } = Route.useParams()
  const search = Route.useSearch()
  const { t, i18n } = useTranslation("releases")
  const projects = useProjects(search.projectId, { autoSelect: false })
  const projectId = projects.project?.projectId
  const release = useRelease(projectId, version)
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined)
  const issues = useReleaseIssues(projectId, version, status)
  const notAvailable = t("metrics.notAvailable")
  const number = numberFormat(i18n.language)

  return (
    <>
      <PageHeader
        crumbs={[t("title")]}
        title={
          <span className="flex items-center gap-1.5">
            <IconCommit aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {version}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <Tabs value="overview">
          <TabsList variant="line">
            <TabsTrigger value="overview">{t("detail.tabs.overview")}</TabsTrigger>
            <TabsTrigger value="commits" disabled>
              {t("detail.tabs.commits")} <Badge variant="secondary">0</Badge>
            </TabsTrigger>
            <TabsTrigger value="files" disabled>
              {t("detail.tabs.filesChanged")} <Badge variant="secondary">0</Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>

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

            <div className="flex flex-wrap items-center gap-2">
              <FilterButton
                label={t("detail.issueFilters.all")}
                active={status === undefined}
                onClick={() => {
                  setStatus(undefined)
                }}
              />
              <FilterButton
                label={t("detail.issueFilters.unresolved")}
                active={status === "unresolved"}
                onClick={() => {
                  setStatus("unresolved")
                }}
              />
              <FilterButton
                label={t("detail.issueFilters.resolved")}
                active={status === "resolved"}
                onClick={() => {
                  setStatus("resolved")
                }}
              />
              <FilterButton
                label={t("detail.issueFilters.ignored")}
                active={status === "ignored"}
                onClick={() => {
                  setStatus("ignored")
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

            <div className="overflow-hidden rounded-md border bg-card">
              {issues.isPending ? (
                <div className="flex flex-col gap-2 p-4">
                  {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-9 w-full" />
                  ))}
                </div>
              ) : issues.isError ? (
                <div className="p-4">
                  <QueryState
                    pending={false}
                    error={issues.error}
                    onRetry={() => {
                      void issues.refetch()
                    }}
                  />
                </div>
              ) : issues.data.issues.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                  {t("detail.noIssues")}
                </p>
              ) : (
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
                    {issues.data.issues.map((issue) => (
                      <tr key={issue.id} className="border-b last:border-b-0">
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
                        <td className={CELL}>
                          {number.format(Option.getOrElse(issue.user_count, () => 0))}
                        </td>
                        <td className={CELL}>
                          {Option.getOrElse(issue.assignee_id, () => notAvailable)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("detail.dateCreated")}</span>
              <span className="text-sm text-muted-foreground">
                {release.data === undefined
                  ? notAvailable
                  : relativeTime(release.data.created_at, i18n.language)}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("detail.lastDeploy")}</span>
              <span className="text-sm text-muted-foreground">{notAvailable}</span>
            </div>

            <div className="overflow-hidden rounded-md border bg-card">
              <p className="border-b px-4 py-3 text-sm font-medium">{t("detail.projectRelease")}</p>
              <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
                <DetailRow
                  label={t("detail.created")}
                  value={
                    release.data === undefined
                      ? notAvailable
                      : shortDate(release.data.created_at, i18n.language)
                  }
                />
                <DetailRow label={t("detail.finalized")} value={notAvailable} />
                <DetailRow label={t("detail.version")} value={version} />
                <DetailRow
                  label={t("detail.semver")}
                  value={semver(version) ? t("detail.yes") : t("detail.no")}
                />
                <DetailRow label={t("detail.package")} value={notAvailable} />
                <DetailRow
                  label={t("detail.firstActivity")}
                  value={
                    release.data === undefined
                      ? notAvailable
                      : relativeTime(release.data.first_seen, i18n.language)
                  }
                />
                <DetailRow
                  label={t("detail.lastActivity")}
                  value={
                    release.data === undefined
                      ? notAvailable
                      : relativeTime(release.data.last_seen, i18n.language)
                  }
                />
                <DetailRow
                  label={t("detail.sourceMaps")}
                  value={
                    <Link
                      to="/settings/projects/$projectId/source-maps"
                      params={{ projectId: projectId ?? "" }}
                      search={{ query: version }}
                      className="hover:underline"
                    >
                      {t("detail.sourceMapsLink")}
                    </Link>
                  }
                />
              </dl>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("detail.sdkVersions")}</span>
              <span className="text-sm text-muted-foreground">{notAvailable}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function DisabledFilter({ label }: { readonly label: string }) {
  return (
    <Button variant="outline" size="lg" disabled>
      {label}
      <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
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

function DetailRow({ label, value }: { readonly label: string; readonly value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right">{value}</dd>
    </div>
  )
}
