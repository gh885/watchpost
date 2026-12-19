import { IconCommit } from "@sentry/icons/commit"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import type { ProjectListItem } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import {
  releaseQueries,
  useRelease,
  useReleaseFiles,
  useUpdateReleaseStatus,
} from "#/domains/releases/queries.ts"
import { ReleaseCommitsPanel } from "#/domains/releases/ReleaseCommits.tsx"
import { ReleaseFilesPanel } from "#/domains/releases/ReleaseFiles.tsx"
import { ReleaseOverview } from "#/domains/releases/ReleaseOverview.tsx"
import { parseReleaseDetailSearch, type ReleaseDetailTab } from "#/domains/releases/search.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle, queryOrNotFound } from "#/shared/lib/route.ts"
import { Badge, Button, Skeleton, Tabs, TabsList, TabsTrigger } from "@/index.ts"

const noop = () => {}

export const Route = createFileRoute("/_app/_project/events/releases/$version")({
  validateSearch: parseReleaseDetailSearch,
  search: { middlewares: [stripSearchParams({ tab: "overview" })] },
  loader: async ({ context, params }) => {
    const { project } = context
    if (project === undefined) return
    void context.queryClient
      .query(releaseQueries.commits(project.projectId, params.version))
      .catch(noop)
    void context.queryClient
      .query(releaseQueries.files(project.projectId, params.version))
      .catch(noop)
    void context.queryClient
      .query(releaseQueries.deploys(project.projectId, params.version))
      .catch(noop)
    await queryOrNotFound(
      context.queryClient.query(releaseQueries.detail(project.projectId, params.version)),
    )
  },
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, match.context.i18n.t("releases:title")) }],
  }),
  pendingComponent: ReleaseDetailPending,
  component: ReleaseDetailRoute,
})

function ReleaseDetailPending() {
  return (
    <>
      <div className="flex h-header flex-none items-center border-b bg-surface px-4">
        <Skeleton className="h-5 w-48" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="flex flex-col gap-3 lg:col-span-3">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <div className="flex flex-col gap-3">
            <Skeleton className="h-48 w-full" />
          </div>
        </div>
      </div>
    </>
  )
}

function ReleaseDetailRoute() {
  const { version } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useProjects(search.projectId)
  if (projects.project === undefined) return null

  return (
    <ReleaseDetailContent
      project={projects.project}
      version={version}
      tab={search.tab ?? "overview"}
      onTabChange={(tab) => {
        void navigate({
          search: (prev) => ({ ...prev, tab }),
          replace: true,
          resetScroll: false,
        })
      }}
    />
  )
}

function ReleaseDetailContent({
  project,
  version,
  tab,
  onTabChange,
}: {
  readonly project: ProjectListItem
  readonly version: string
  readonly tab: ReleaseDetailTab
  readonly onTabChange: (tab: ReleaseDetailTab) => void
}) {
  const { t } = useTranslation("releases")
  const { projectId } = project
  const release = useRelease(projectId, version)
  const files = useReleaseFiles(projectId, version)
  const updateStatus = useUpdateReleaseStatus(version)
  const archived = release.data.status === "archived"
  const commitCount = release.data.commit_count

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
          project.canAdmin ? (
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
      <div
        data-scroll-restoration-id="console-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
      >
        <Tabs
          value={tab}
          onValueChange={(v: unknown) => {
            if (v === "overview" || v === "commits" || v === "files") onTabChange(v)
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
