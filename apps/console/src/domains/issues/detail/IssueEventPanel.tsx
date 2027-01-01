import { useInfiniteQuery, useQuery, type UseQueryResult } from "@tanstack/react-query"
import {
  parseEventSearch,
  type EventId,
  type Issue,
  type OrganizationId,
  type ProjectId,
  type StoredEvent,
} from "@watchpost/contract"
import { Option, Result } from "effect"
import { useTranslation } from "react-i18next"

import { EventBody } from "#/domains/events/detail/EventBody.tsx"
import {
  issueQueries,
  type IssueDetailFilters,
  type IssueEventFilters,
} from "#/domains/issues/queries.ts"
import { issueSearchErrorMessage } from "#/domains/issues/search/errors.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search/params.ts"
import { compact } from "#/shared/object.ts"
import { QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { IssueCopyAsMenu } from "./CopyAsMenu.tsx"
import { IssueEventsTable } from "./EventsTable.tsx"
import { IssueAttachmentsPanel, IssueFeedbackPanel } from "./IssueContextPanels.tsx"
import { IssueEventTabs, type IssueEventMode, type IssueEventView } from "./Tabs.tsx"

type SelectedEventState = {
  readonly selected: Option.Option<StoredEvent>
}

function SelectedEventView({
  eventQuery,
  organizationId,
  projectId,
  projectSlugs,
  canWrite,
  onShowTag,
}: {
  readonly eventQuery: UseQueryResult<SelectedEventState>
  readonly organizationId: OrganizationId | undefined
  readonly projectId: ProjectId
  readonly projectSlugs: ReadonlyMap<ProjectId, string> | undefined
  readonly canWrite: boolean
  readonly onShowTag: (tagKey?: string) => void
}) {
  const { t } = useTranslation("issues")
  if (eventQuery.isPending) return <QueryPendingSkeleton />
  if (eventQuery.isLoadingError) {
    return (
      <QueryError
        onRetry={() => {
          void eventQuery.refetch()
        }}
      />
    )
  }
  if (Option.isNone(eventQuery.data.selected)) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("detail.body.noEvent")}</EmptyTitle>
          <EmptyDescription>{t("detail.body.noEventDescription")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <EventBody
      event={eventQuery.data.selected.value}
      organizationId={organizationId}
      projectId={projectId}
      projectSlugs={projectSlugs}
      canWrite={canWrite}
      onShowTag={onShowTag}
    />
  )
}

function resolveView(panel: IssueDetailSearch["panel"]): IssueEventView {
  if (panel === "events" || panel === "attachments" || panel === "feedback") return panel
  return "event"
}

function resolveMode(eventId: EventId | undefined, first: EventId | undefined): IssueEventMode {
  if (eventId === undefined) return "recommended"
  return eventId === first ? "first" : "latest"
}

export function IssueEventPanel({
  issue,
  organizationId,
  projectId,
  projectSlug,
  projectSlugs,
  canWrite,
  filters,
  search,
  onSearchChange,
  onShowTag,
}: {
  readonly issue: Issue
  readonly organizationId: OrganizationId | undefined
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly projectSlugs?: ReadonlyMap<ProjectId, string> | undefined
  readonly canWrite: boolean
  readonly filters: IssueDetailFilters
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly onShowTag: (tagKey?: string) => void
}) {
  const { t } = useTranslation("issues")
  const queryParse = parseEventSearch(Option.fromUndefinedOr(search.query))
  const queryDiagnostic = Result.isFailure(queryParse) ? queryParse.failure[0] : undefined
  const eventFilters: IssueEventFilters = compact({ ...filters, query: search.query })
  const eventQuery = useQuery(
    issueQueries.event(
      projectId,
      issue.id,
      compact({ ...eventFilters, eventId: search.eventId }),
      queryDiagnostic === undefined,
    ),
  )
  const attachmentsQuery = useInfiniteQuery(issueQueries.attachments(projectId, issue.id))
  const feedbackQuery = useInfiniteQuery(issueQueries.feedback(projectId, issue.id))

  if (queryDiagnostic !== undefined) {
    return (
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
    )
  }

  const data = eventQuery.data
  const selectedEvent = data && Option.getOrUndefined(data.selected)
  const first = data && Option.getOrUndefined(data.first)?.eventId
  const latest = data && Option.getOrUndefined(data.latest)?.eventId
  const view = resolveView(search.panel)
  const selectEvent = (eventId: EventId) => {
    onSearchChange({ eventId, panel: undefined })
  }

  return (
    <>
      <IssueEventTabs
        view={view}
        projectId={projectId}
        eventCount={issue.count}
        attachmentCount={attachmentsQuery.data?.pages[0]?.total ?? 0}
        feedbackCount={feedbackQuery.data?.pages[0]?.total ?? 0}
        copyAs={
          selectedEvent && (
            <IssueCopyAsMenu issue={issue} slug={projectSlug} event={selectedEvent} />
          )
        }
        first={first}
        latest={latest}
        previous={data && Option.getOrUndefined(data.previous)}
        next={data && Option.getOrUndefined(data.next)}
        selected={selectedEvent?.event.event_id}
        mode={resolveMode(search.eventId, first)}
        onSelect={(eventId) => {
          onSearchChange({ eventId })
        }}
        onViewChange={(nextView) => {
          onSearchChange({ panel: nextView === "event" ? undefined : nextView })
        }}
        onModeChange={(nextMode) => {
          if (nextMode === "recommended") {
            onSearchChange({ eventId: undefined })
            return
          }
          const eventId = nextMode === "first" ? first : latest
          if (eventId !== undefined) onSearchChange({ eventId })
        }}
      />
      {view === "events" && (
        <IssueEventsTable
          key={search.query ?? ""}
          projectId={projectId}
          issueId={issue.id}
          filters={eventFilters}
          selected={selectedEvent?.event.event_id}
          onSelect={selectEvent}
        />
      )}
      {view === "attachments" && (
        <IssueAttachmentsPanel
          projectId={projectId}
          issueId={issue.id}
          canWrite={canWrite}
          onSelectEvent={selectEvent}
        />
      )}
      {view === "feedback" && (
        <IssueFeedbackPanel
          projectId={projectId}
          issueId={issue.id}
          canWrite={canWrite}
          onSelectEvent={selectEvent}
        />
      )}
      {view === "event" && (
        <SelectedEventView
          eventQuery={eventQuery}
          organizationId={organizationId}
          projectId={projectId}
          projectSlugs={projectSlugs}
          canWrite={canWrite}
          onShowTag={onShowTag}
        />
      )}
    </>
  )
}
