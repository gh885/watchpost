import { IconCommit } from "@sentry/icons/commit"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import {
  useRelease,
  useReleaseCommits,
  useReleaseFiles,
  useUpdateReleaseStatus,
} from "#/domains/releases/queries.ts"
import { ReleaseCommitsPanel } from "#/domains/releases/ReleaseCommits.tsx"
import { ReleaseFilesPanel } from "#/domains/releases/ReleaseFiles.tsx"
import { ReleaseOverview } from "#/domains/releases/ReleaseOverview.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { Badge, Button, Tabs, TabsList, TabsTrigger } from "@/index.ts"

export const Route = createFileRoute("/events/releases/$version")({
  validateSearch: (search: Record<string, unknown>) =>
    typeof search.projectId === "string" ? { projectId: search.projectId } : {},
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "releases:title") }],
  }),
  component: ReleaseDetailRoute,
})

type DetailTab = "overview" | "commits" | "files"

function ArchiveAction({
  projectId,
  version,
  archived,
  canAdmin,
}: {
  readonly projectId: string | undefined
  readonly version: string
  readonly archived: boolean
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("releases")
  const updateStatus = useUpdateReleaseStatus(projectId, version)
  if (!canAdmin) return null
  return (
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
  )
}

function ReleaseHeader({
  projectId,
  version,
  canAdmin,
}: {
  readonly projectId: string | undefined
  readonly version: string
  readonly canAdmin: boolean
}) {
  const { t } = useTranslation("releases")
  const release = useRelease(projectId, version)
  const archived = release.data?.status === "archived"
  return (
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
        release.data === undefined ? null : (
          <ArchiveAction
            projectId={projectId}
            version={version}
            archived={archived}
            canAdmin={canAdmin}
          />
        )
      }
    />
  )
}

function ReleaseTabs({
  tab,
  onTabChange,
  commitCount,
  fileCount,
}: {
  readonly tab: DetailTab
  readonly onTabChange: (tab: DetailTab) => void
  readonly commitCount: number
  readonly fileCount: number
}) {
  const { t } = useTranslation("releases")
  return (
    <Tabs
      value={tab}
      onValueChange={(value: unknown) => {
        if (value === "overview" || value === "commits" || value === "files") onTabChange(value)
      }}
    >
      <TabsList variant="line">
        <TabsTrigger value="overview">{t("detail.tabs.overview")}</TabsTrigger>
        <TabsTrigger value="commits">
          {t("detail.tabs.commits")} <Badge variant="secondary">{commitCount}</Badge>
        </TabsTrigger>
        <TabsTrigger value="files">
          {t("detail.tabs.filesChanged")} <Badge variant="secondary">{fileCount}</Badge>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

function ReleaseDetailRoute() {
  const { version } = Route.useParams()
  const search = Route.useSearch()
  const projects = useProjects(search.projectId, { autoSelect: false })
  const projectId = projects.project?.projectId
  const release = useRelease(projectId, version)
  const commits = useReleaseCommits(projectId, version)
  const files = useReleaseFiles(projectId, version)
  const [tab, setTab] = useState<DetailTab>("overview")
  const commitCount = release.data?.commit_count ?? commits.data?.commits.length ?? 0
  const canAdmin = projects.project?.canAdmin ?? false

  return (
    <>
      <ReleaseHeader projectId={projectId} version={version} canAdmin={canAdmin} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <ReleaseTabs
          tab={tab}
          onTabChange={setTab}
          commitCount={commitCount}
          fileCount={files.data?.files.length ?? 0}
        />
        {tab === "commits" ? (
          <div className="mt-3">
            <ReleaseCommitsPanel projectId={projectId} version={version} />
          </div>
        ) : tab === "files" ? (
          <div className="mt-3">
            <ReleaseFilesPanel projectId={projectId} version={version} />
          </div>
        ) : (
          <ReleaseOverview projectId={projectId} version={version} />
        )}
      </div>
    </>
  )
}
