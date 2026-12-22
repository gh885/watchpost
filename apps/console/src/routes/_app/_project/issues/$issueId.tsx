import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import type { IssueId, OrganizationId, ProjectId } from "@watchpost/contract"
import { parseEventSearch } from "@watchpost/issues"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { sessionQueries } from "#/auth/client.ts"
import { IssueRetentionNotice } from "#/domains/issues/controls/IssueRetentionNotice.tsx"
import { demoDetailSections } from "#/domains/issues/detail/demo.ts"
import { IssueDetailHeader, type IssueProject } from "#/domains/issues/detail/Header.tsx"
import { IssueEventPanel } from "#/domains/issues/detail/IssueEventPanel.tsx"
import { PerformanceIssueBody } from "#/domains/issues/detail/PerformanceIssue.tsx"
import { IssueDetailRail } from "#/domains/issues/detail/Rail.tsx"
import { IssueTagDrawer } from "#/domains/issues/detail/TagDrawer.tsx"
import { IssueTagsPanel } from "#/domains/issues/detail/Tags.tsx"
import { IssueDetailToolbar } from "#/domains/issues/detail/Toolbar.tsx"
import { useIssueActions } from "#/domains/issues/detail/use-issue-actions.ts"
import { IssueEventVolume } from "#/domains/issues/detail/Volume.tsx"
import { issueQueries, type IssueDetailFilters } from "#/domains/issues/queries.ts"
import {
  parseIssueDetailSearch,
  type IssueDetailSearch,
  type IssueDetailSearchPatch,
} from "#/domains/issues/search/params.ts"
import { organizationQueries } from "#/domains/organizations/queries.ts"
import { projectSlugMap, useProjects } from "#/domains/projects/queries.ts"
import { parseIssueId } from "#/shared/api/ids.ts"
import { resolveRangeWindow } from "#/shared/lib/format.ts"
import { compact } from "#/shared/lib/object.ts"
import { useStoredState } from "#/shared/lib/storage.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"
import { Skeleton } from "@/index.ts"

const ASIDE_STORAGE_KEY = "watchpost.issue-detail.aside"
const parseAsideOpen = (raw: Option.Option<string>): boolean =>
  Option.getOrElse(raw, () => "open") !== "closed"
const serializeAsideOpen = (open: boolean): string => (open ? "open" : "closed")

function scrollToOccurrences() {
  document.getElementById("performance-occurrences")?.scrollIntoView({ block: "start" })
}

export const Route = createFileRoute("/_app/_project/issues/$issueId")({
  params: {
    parse: ({ issueId }) => {
      const parsed = parseIssueId(issueId)
      return parsed === false ? false : { issueId: parsed }
    },
  },
  validateSearch: parseIssueDetailSearch,
  search: { middlewares: [stripSearchParams({ panel: "event", tagSort: "-count" })] },
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    environment: search.environment,
    range: search.range,
    start: search.start,
    end: search.end,
  }),
  loader: async ({ context, params, deps, location }) => {
    const { project } = context
    if (project === undefined) return
    const filters: IssueDetailFilters = compact({
      environment: deps.environment,
      ...resolveRangeWindow(deps.range, deps.start, deps.end),
    })
    if (context.organizationId !== undefined) {
      prefetch(context.queryClient.query(organizationQueries.members(context.organizationId)))
    }
    const currentSearch = parseIssueDetailSearch(location.search)
    if (parseEventSearch(Option.fromUndefinedOr(currentSearch.query)).diagnostics.length === 0) {
      prefetch(
        context.queryClient.query(
          issueQueries.event(
            project.projectId,
            params.issueId,
            compact({
              ...filters,
              query: currentSearch.query,
              eventId: currentSearch.eventId,
            }),
          ),
        ),
      )
    }
    await queryOrNotFound(
      context.queryClient.query(issueQueries.detail(project.projectId, params.issueId, filters)),
    )
  },
  head: pageHead("issues:title"),
  pendingComponent: IssueDetailPending,
  component: IssueDetailRoute,
})

function IssueDetailPending() {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card">
      <div className="flex flex-col gap-3 border-b px-4 py-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-6 w-2/5" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
      <div className="grid flex-1 gap-4 bg-background p-4 lg:grid-cols-4">
        <div className="flex flex-col gap-3 lg:col-span-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
        <div className="hidden flex-col gap-3 lg:flex">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </div>
  )
}

function IssueDetailRoute() {
  const { issueId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useProjects(search.projectId)
  const projectSlugs = projectSlugMap(projects.projects)
  if (projects.project === undefined) return null

  return (
    <div
      data-scroll-restoration-id="console-scroll"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-34"
    >
      <IssueDetailContent
        issueId={issueId}
        project={{
          projectId: projects.project.projectId,
          slug: projects.project.slug,
          platform: Option.getOrUndefined(projects.project.platform),
        }}
        organizationId={projects.project.organizationId}
        projectSlugs={projectSlugs}
        canWrite={projects.project.canWrite}
        search={search}
        onSearchChange={(patch) =>
          void navigate({
            search: (prev) => parseIssueDetailSearch({ ...prev, ...patch }),
            replace: true,
            resetScroll: false,
          })
        }
      />
    </div>
  )
}

function IssueDetailContent({
  issueId,
  project,
  organizationId,
  projectSlugs,
  canWrite,
  search,
  onSearchChange,
}: {
  readonly issueId: IssueId
  readonly project: IssueProject
  readonly organizationId: OrganizationId | undefined
  readonly projectSlugs: ReadonlyMap<ProjectId, string>
  readonly canWrite: boolean
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
}) {
  const { t } = useTranslation("issues")
  const navigate = Route.useNavigate()
  const currentUserId = useQuery(sessionQueries.current()).data?.user.id
  const [asideOpen, , updateAsideOpen] = useStoredState(
    ASIDE_STORAGE_KEY,
    parseAsideOpen,
    serializeAsideOpen,
    true,
  )
  const toggleAside = () => {
    updateAsideOpen((current) => !current)
  }
  const { projectId } = project
  const filters: IssueDetailFilters = compact({
    environment: search.environment,
    ...resolveRangeWindow(search.range, search.start, search.end),
  })
  const { data: issue } = useSuspenseQuery(issueQueries.detail(projectId, issueId, filters))
  const isPerformance = issue.issue_category === "performance"
  const members = useQuery(organizationQueries.members(organizationId))
  const actions = useIssueActions({
    projectId,
    issueId,
    t,
    onDeleted: () => {
      void navigate({ to: "/issues", search: { projectId } })
    },
  })
  const openDrawer = (tagKey?: string) => {
    onSearchChange({ drawer: "distributions", tagKey, tagSort: "-count" })
  }

  return (
    <div className="console-issue-detail flex min-h-full flex-col bg-card">
      <IssueDetailHeader
        issue={issue}
        project={project}
        period={search.range ?? "30d"}
        members={members.data ?? []}
        currentUserId={currentUserId}
        canWrite={canWrite}
        busy={actions.busy}
        deletePending={actions.deletePending}
        onStatusChange={actions.onStatusChange}
        onPriorityChange={actions.onPriorityChange}
        onAssigneeChange={actions.onAssigneeChange}
        onDelete={actions.onDelete}
        onShowEvents={() => {
          if (isPerformance) scrollToOccurrences()
          else onSearchChange({ panel: "events" })
        }}
        onShowUsers={() => {
          if (isPerformance) scrollToOccurrences()
          else openDrawer("user")
        }}
      />
      <div className="console-issue-detail-body grid flex-1 items-stretch bg-card">
        <div className="relative flex min-w-0 flex-col bg-background px-4 pt-3">
          <IssueDetailToolbar
            projectId={projectId}
            search={search}
            onSearchChange={onSearchChange}
            asideOpen={asideOpen}
            onToggleAside={toggleAside}
            showSearch={!isPerformance}
          />
          <IssueRetentionNotice start={filters.start} />
          {isPerformance ? (
            <PerformanceIssueBody
              organizationId={organizationId}
              projectId={projectId}
              projectSlugs={projectSlugs}
              issue={issue}
              filters={filters}
            />
          ) : (
            <>
              <div className="mt-3 flex items-stretch gap-2">
                <IssueEventVolume volume={demoDetailSections.volume} />
                <IssueTagsPanel
                  projectId={projectId}
                  issueId={issue.id}
                  environment={search.environment}
                  start={filters.start}
                  end={filters.end}
                  onShowAll={() => {
                    openDrawer()
                  }}
                />
              </div>
              <IssueEventPanel
                issue={issue}
                organizationId={organizationId}
                projectId={projectId}
                projectSlug={project.slug}
                projectSlugs={projectSlugs}
                canWrite={canWrite}
                filters={filters}
                search={search}
                onSearchChange={onSearchChange}
                onShowTag={openDrawer}
              />
            </>
          )}
        </div>
        {asideOpen && (
          <IssueDetailRail
            issue={issue}
            projectId={projectId}
            members={members.data ?? []}
            canWrite={canWrite}
          />
        )}
      </div>
      {search.drawer === "distributions" && (
        <IssueTagDrawer
          projectId={projectId}
          issueId={issue.id}
          environment={search.environment}
          start={filters.start}
          end={filters.end}
          tagKey={search.tagKey}
          tagSort={search.tagSort ?? "-count"}
          onOpenChange={(open) => {
            if (!open) onSearchChange({ drawer: undefined, tagKey: undefined, tagSort: undefined })
          }}
          onTagKeyChange={(tagKey) => {
            onSearchChange({ tagKey })
          }}
          onSortChange={(tagSort) => {
            onSearchChange({ tagSort })
          }}
        />
      )}
    </div>
  )
}
