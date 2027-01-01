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
import { QueryError, QueryFallback } from "#/shared/query/QueryFeedback.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { IssueCopyAsMenu } from "./CopyAsMenu.tsx"
import { IssueEventsTable } from "./EventsTable.tsx"
import { IssueAttachmentsPanel, IssueFeedbackPanel } from "./IssueContextPanels.tsx"
import { IssueEventTabs, type IssueEventMode, type IssueEventView } from "./Tabs.tsx"

type SelectedEventState = {
  readonly selected: StoredEvent | undefined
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
  if (eventQuery.data === undefined) return <QueryFallback query={eventQuery} />
  if (eventQuery.data.selected === undefined) {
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
      event={eventQuery.data.selected}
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
  const eventQuery = useQuery({
    ...issueQueries.event(
      projectId,
      issue.id,
      compact({ ...eventFilters, eventId: search.eventId }),
      queryDiagnostic === undefined,
    ),
    select: ({ selected, first, latest, previous, next }) => ({
      selected: Option.getOrUndefined(selected),
      first: Option.getOrUndefined(first)?.eventId,
      latest: Option.getOrUndefined(latest)?.eventId,
      previous: Option.getOrUndefined(previous),
      next: Option.getOrUndefined(next),
    }),
  })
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

  const { selected: selectedEvent, first, latest, previous, next } = eventQuery.data ?? {}
  const selectedId = selectedEvent?.event.event_id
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
        previous={previous}
        next={next}
        selected={selectedId}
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
          selected={selectedId}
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
