import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { parseEventSearch } from "@watchpost/issues"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { useSessionUserId } from "#/auth/client.ts"
import { useAsideOpen } from "#/domains/issues/detail/aside.ts"
import { IssueCopyAsMenu } from "#/domains/issues/detail/CopyAsMenu.tsx"
import { demoDetailSections } from "#/domains/issues/detail/demo.ts"
import { IssueEventBody } from "#/domains/issues/detail/EventBody.tsx"
import { IssueEventsTable } from "#/domains/issues/detail/EventsTable.tsx"
import { IssueDetailHeader, type IssueProject } from "#/domains/issues/detail/Header.tsx"
import { IssueDetailRail } from "#/domains/issues/detail/Rail.tsx"
import {
  IssueEventTabs,
  type IssueEventMode,
  type IssueEventView,
} from "#/domains/issues/detail/Tabs.tsx"
import { IssueTagDrawer } from "#/domains/issues/detail/TagDrawer.tsx"
import { IssueTagsPanel } from "#/domains/issues/detail/Tags.tsx"
import { IssueDetailToolbar } from "#/domains/issues/detail/Toolbar.tsx"
import { IssueEventVolume } from "#/domains/issues/detail/Volume.tsx"
import { IssueRetentionNotice } from "#/domains/issues/IssueRetentionNotice.tsx"
import {
  issueQueries,
  useDeleteIssue,
  useIssueAssignee,
  useIssuePriority,
  useIssueStatus,
  type IssueDetailFilters,
  type IssueEventFilters,
} from "#/domains/issues/queries.ts"
import { issueSearchErrorMessage } from "#/domains/issues/search-errors.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search.ts"
import { useOrganizationMembers } from "#/domains/organizations/queries.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { QueryError } from "#/shared/query/feedback.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle, Skeleton } from "@/index.ts"

export function IssueDetailShell({
  issueId,
  project,
  organizationId,
  canWrite,
  search,
  onSearchChange,
}: {
  readonly issueId: string
  readonly project: IssueProject
  readonly organizationId: string | undefined
  readonly canWrite: boolean
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
}) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate()
  const currentUserId = useSessionUserId()
  const [asideOpen, toggleAside] = useAsideOpen()
  const { projectId } = project
  const filters: IssueDetailFilters = {
    ...(search.environment === undefined ? {} : { environment: search.environment }),
    ...resolveRangeWindow(search.range, search.start, search.end),
  }
  const queryValidation = parseEventSearch(Option.fromUndefinedOr(search.query))
  const queryDiagnostic = queryValidation.diagnostics[0]
  const eventFilters: IssueEventFilters = {
    ...filters,
    ...(search.query === undefined ? {} : { query: search.query }),
  }
  const issueQuery = useQuery(issueQueries.detail(projectId, issueId, filters))
  const eventQuery = useQuery(
    issueQueries.event(
      projectId,
      issueId,
      {
        ...eventFilters,
        ...(search.eventId === undefined ? {} : { eventId: search.eventId }),
      },
      queryDiagnostic === undefined,
    ),
  )
  const members = useOrganizationMembers(organizationId)
  const statusMutation = useIssueStatus(projectId, issueId)
  const deleteMutation = useDeleteIssue(projectId, issueId)
  const priorityMutation = useIssuePriority(projectId)
  const assigneeMutation = useIssueAssignee(projectId)
  const data = eventQuery.data
  const selectedEvent = data && Option.getOrUndefined(data.selected)
  const first = data && Option.getOrUndefined(data.first)?.eventId
  const latest = data && Option.getOrUndefined(data.latest)?.eventId
  const previous = data && Option.getOrUndefined(data.previous)
  const next = data && Option.getOrUndefined(data.next)
  const view: IssueEventView = search.panel === "events" ? "events" : "event"
  const mode: IssueEventMode =
    search.eventId === undefined ? "recommended" : search.eventId === first ? "first" : "latest"
  const openDrawer = (tagKey?: string) => {
    onSearchChange({ drawer: "distributions", tagKey, tagSort: "-count" })
  }

  if (issueQuery.isPending) {
    return (
      <div className="flex flex-col gap-3 p-8">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  }
  if (issueQuery.isLoadingError) {
    return (
      <QueryError
        onRetry={() => {
          void issueQuery.refetch()
        }}
      />
    )
  }
  const issue = issueQuery.data

  return (
    <div className="console-issue-detail flex min-h-full flex-col bg-card">
      <IssueDetailHeader
        issue={issue}
        project={project}
        period={search.range ?? "30d"}
        members={members.data ?? []}
        currentUserId={currentUserId}
        canWrite={canWrite}
        busy={statusMutation.isPending || priorityMutation.isPending || assigneeMutation.isPending}
        deletePending={deleteMutation.isPending}
        onStatusChange={(input) => {
          statusMutation.mutate(input, mutationToast({ error: t("detail.updateError") }))
        }}
        onPriorityChange={(priority) => {
          priorityMutation.mutate(
            { issueIds: [issue.id], priority },
            mutationToast({ error: t("feed.priorityError") }),
          )
        }}
        onAssigneeChange={(assigneeId) => {
          assigneeMutation.mutate(
            { issueId: issue.id, assigneeId },
            mutationToast({ error: t("feed.assigneeError") }),
          )
        }}
        onDelete={() => {
          deleteMutation.mutate(
            undefined,
            mutationToast({
              error: t("detail.updateError"),
              onSuccess: () => void navigate({ to: "/issues", search: { projectId } }),
            }),
          )
        }}
        onShowEvents={() => {
          onSearchChange({ panel: "events" })
        }}
        onShowUsers={() => {
          openDrawer("user")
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
          />
          <IssueRetentionNotice start={filters.start} />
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
          {queryDiagnostic !== undefined ? (
            <div className="mt-3">
              <QueryError
                title={t("search.errorTitle")}
                description={issueSearchErrorMessage(
                  queryDiagnostic,
                  queryDiagnostic.key,
                  queryDiagnostic.value,
                  t,
                )}
              />
            </div>
          ) : (
            <>
              <IssueEventTabs
                view={view}
                projectId={projectId}
                copyAs={
                  selectedEvent && (
                    <IssueCopyAsMenu issue={issue} slug={project.slug} event={selectedEvent} />
                  )
                }
                first={first}
                latest={latest}
                previous={previous}
                next={next}
                selected={selectedEvent?.event.event_id}
                mode={mode}
                onSelect={(eventId) => {
                  onSearchChange({ eventId })
                }}
                onViewChange={(nextView) => {
                  onSearchChange({ panel: nextView === "events" ? "events" : undefined })
                }}
                onModeChange={(nextMode) => {
                  const target =
                    nextMode === "recommended" ? undefined : nextMode === "first" ? first : latest
                  if (nextMode === "recommended" || target !== undefined)
                    onSearchChange({ eventId: target })
                }}
              />
              {view === "events" ? (
                <IssueEventsTable
                  key={search.query ?? ""}
                  projectId={projectId}
                  issueId={issue.id}
                  filters={eventFilters}
                  selected={selectedEvent?.event.event_id}
                  onSelect={(eventId) => {
                    onSearchChange({ eventId, panel: undefined })
                  }}
                />
              ) : eventQuery.isPending ? (
                <div className="flex flex-col gap-3 p-8">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : eventQuery.isLoadingError ? (
                <QueryError
                  onRetry={() => {
                    void eventQuery.refetch()
                  }}
                />
              ) : Option.isNone(eventQuery.data.selected) ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>{t("detail.body.noEvent")}</EmptyTitle>
                    <EmptyDescription>{t("detail.body.noEventDescription")}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <IssueEventBody
                  event={eventQuery.data.selected.value}
                  projectId={projectId}
                  onShowTag={openDrawer}
                />
              )}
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
