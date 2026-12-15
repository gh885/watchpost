import { IconChevron } from "@sentry/icons/chevron"
import { IconCommit } from "@sentry/icons/commit"
import { IconInfo } from "@sentry/icons/info"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { relativeTime, semver, shortDate } from "#/domains/releases/format.ts"
import {
  useRelease,
  useReleaseCommits,
  useReleaseDeploys,
  useReleaseFiles,
  useReleaseIssues,
  useUpdateReleaseStatus,
} from "#/domains/releases/queries.ts"
import { ReleaseCommitsPanel } from "#/domains/releases/ReleaseCommits.tsx"
import { ReleaseFilesPanel } from "#/domains/releases/ReleaseFiles.tsx"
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

type DetailTab = "overview" | "commits" | "files"

function ReleaseDetailRoute() {
  const { version } = Route.useParams()
  const search = Route.useSearch()
  const { t, i18n } = useTranslation("releases")
  const projects = useProjects(search.projectId, { autoSelect: false })
  const projectId = projects.project?.projectId
  const release = useRelease(projectId, version)
  const commits = useReleaseCommits(projectId, version)
  const files = useReleaseFiles(projectId, version)
  const deploys = useReleaseDeploys(projectId, version)
  const updateStatus = useUpdateReleaseStatus(projectId, version)
  const [tab, setTab] = useState<DetailTab>("overview")
  const [status, setStatus] = useState<IssueStatus | undefined>(undefined)
  const issues = useReleaseIssues(projectId, version, status)
  const notAvailable = t("metrics.notAvailable")
  const number = numberFormat(i18n.language)
  const archived = release.data?.status === "archived"
  const canAdmin = projects.project?.canAdmin ?? false
  const latestDeploy = deploys.data?.deploys[0]

  return (
    <>
      <PageHeader
        crumbs={[t("title")]}
        title={
          <span className="flex items-center gap-1.5">
            <IconCommit aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {version}
            {archived ? <Badge variant="outline">{t("detail.archived")}</Badge> : null}
          </span>
        }
        actions={
          release.data !== undefined && canAdmin ? (
            <Button
              variant="outline"
              size="sm"
              disabled={updateStatus.isPending}
              onClick={() => {
                updateStatus.mutate(archived ? "open" : "archived")
              }}
            >
              {archived ? t("detail.actions.restore") : t("detail.actions.archive")}
            </Button>
          ) : null
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <Tabs
          value={tab}
          onValueChange={(value: unknown) => {
            if (value === "overview" || value === "commits" || value === "files") setTab(value)
          }}
        >
          <TabsList variant="line">
            <TabsTrigger value="overview">{t("detail.tabs.overview")}</TabsTrigger>
            <TabsTrigger value="commits">
              {t("detail.tabs.commits")}{" "}
              <Badge variant="secondary">
                {release.data?.commit_count ?? commits.data?.commits.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="files">
              {t("detail.tabs.filesChanged")}{" "}
              <Badge variant="secondary">{files.data?.files.length ?? 0}</Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "commits" ? (
          <div className="mt-3">
            <ReleaseCommitsPanel projectId={projectId} version={version} />
          </div>
        ) : tab === "files" ? (
          <div className="mt-3">
            <ReleaseFilesPanel projectId={projectId} version={version} />
          </div>
        ) : (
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
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "ml-auto",
                  })}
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
                <span className="text-sm text-muted-foreground">
                  {latestDeploy === undefined
                    ? notAvailable
                    : `${latestDeploy.environment} · ${relativeTime(latestDeploy.date_finished, i18n.language)}`}
                </span>
                {latestDeploy === undefined
                  ? null
                  : Option.match(latestDeploy.name, {
                      onNone: () => null,
                      onSome: (name) => (
                        <span className="truncate text-xs text-muted-foreground">{name}</span>
                      ),
                    })}
              </div>

              <div className="overflow-hidden rounded-md border bg-card">
                <p className="border-b px-4 py-3 text-sm font-medium">
                  {t("detail.projectRelease")}
                </p>
                <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
                  <DetailRow
                    label={t("detail.created")}
                    value={
                      release.data === undefined
                        ? notAvailable
                        : shortDate(release.data.created_at, i18n.language)
                    }
                  />
                  <DetailRow
                    label={t("detail.finalized")}
                    value={
                      release.data === undefined
                        ? notAvailable
                        : Option.match(release.data.released_at, {
                            onNone: () => notAvailable,
                            onSome: (seconds) => shortDate(seconds, i18n.language),
                          })
                    }
                  />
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

              {deploys.data !== undefined && deploys.data.deploys.length > 0 ? (
                <div className="overflow-hidden rounded-md border bg-card">
                  <p className="border-b px-4 py-3 text-sm font-medium">
                    {t("detail.deploys.title")}
                  </p>
                  <ul className="flex flex-col divide-y text-sm">
                    {deploys.data.deploys.map((deploy) => (
                      <li key={deploy.id} className="flex flex-col gap-0.5 px-4 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">{deploy.environment}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {relativeTime(deploy.date_finished, i18n.language)}
                          </span>
                        </div>
                        {Option.match(deploy.name, {
                          onNone: () => null,
                          onSome: (name) => (
                            <span className="truncate text-xs text-muted-foreground">{name}</span>
                          ),
                        })}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium">{t("detail.sdkVersions")}</span>
                <span className="text-sm text-muted-foreground">{notAvailable}</span>
              </div>
            </div>
          </div>
        )}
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
