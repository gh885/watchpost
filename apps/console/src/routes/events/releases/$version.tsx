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
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "releases:title") }] }),
  component: ReleaseDetailRoute,
})

function ReleaseDetailRoute() {
  const { version } = Route.useParams()
  const { t } = useTranslation("releases")
  const projects = useProjects(Route.useSearch().projectId)
  const projectId = projects.project?.projectId
  const release = useRelease(projectId, version)
  const commits = useReleaseCommits(projectId, version)
  const files = useReleaseFiles(projectId, version)
  const updateStatus = useUpdateReleaseStatus(version)
  const [tab, setTab] = useState<"overview" | "commits" | "files">("overview")
  const archived = release.data?.status === "archived"
  const commitCount = release.data?.commit_count ?? commits.data?.commits.length ?? 0

  return (
    <>
      <PageHeader
        crumbs={[t("title")]}
        title={
          <span className="flex items-center gap-1.5">
            <IconCommit aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {version}
            {archived && <Badge variant="outline">{t("detail.archived")}</Badge>}
          </span>
        }
        actions={
          release.data !== undefined &&
          projectId !== undefined &&
          (projects.project?.canAdmin ?? false) ? (
            <Button
              variant="outline"
              size="sm"
              disabled={updateStatus.isPending}
              onClick={() => {
                updateStatus.mutate({ projectId, status: archived ? "open" : "archived" })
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
          onValueChange={(v: unknown) => {
            if (v === "overview" || v === "commits" || v === "files") setTab(v)
          }}
        >
          <TabsList variant="line">
            <TabsTrigger value="overview">{t("detail.tabs.overview")}</TabsTrigger>
            <TabsTrigger value="commits">
              {t("detail.tabs.commits")} <Badge variant="secondary">{commitCount}</Badge>
            </TabsTrigger>
            <TabsTrigger value="files">
              {t("detail.tabs.filesChanged")}{" "}
              <Badge variant="secondary">{files.data?.files.length ?? 0}</Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {tab === "overview" ? (
          <ReleaseOverview projectId={projectId} version={version} release={release.data} />
        ) : (
          <div className="mt-3">
            {tab === "commits" ? (
              <ReleaseCommitsPanel projectId={projectId} version={version} />
            ) : (
              <ReleaseFilesPanel projectId={projectId} version={version} />
            )}
          </div>
        )}
      </div>
    </>
  )
}
