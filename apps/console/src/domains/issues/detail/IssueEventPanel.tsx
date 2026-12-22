import { useQuery } from "@tanstack/react-query"
import type { Issue, OrganizationId, ProjectId } from "@watchpost/contract"
import { parseEventSearch } from "@watchpost/issues"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { EventBody } from "#/domains/events/detail/EventBody.tsx"
import {
  issueQueries,
  type IssueDetailFilters,
  type IssueEventFilters,
} from "#/domains/issues/queries.ts"
import { issueSearchErrorMessage } from "#/domains/issues/search/errors.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search/params.ts"
import { compact } from "#/shared/lib/object.ts"
import { QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

import { IssueCopyAsMenu } from "./CopyAsMenu.tsx"
import { IssueEventsTable } from "./EventsTable.tsx"
import { IssueEventTabs, type IssueEventMode, type IssueEventView } from "./Tabs.tsx"

export function IssueEventPanel({
  issue,
  organizationId,
  projectId,
  projectSlug,
  projectSlugs,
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
  readonly filters: IssueDetailFilters
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly onShowTag: (tagKey?: string) => void
}) {
  const { t } = useTranslation("issues")
  const queryDiagnostic = parseEventSearch(Option.fromUndefinedOr(search.query)).diagnostics[0]
  const eventFilters: IssueEventFilters = compact({ ...filters, query: search.query })
  const eventQuery = useQuery(
    issueQueries.event(
      projectId,
      issue.id,
      compact({ ...eventFilters, eventId: search.eventId }),
      queryDiagnostic === undefined,
    ),
  )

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
  const previous = data && Option.getOrUndefined(data.previous)
  const next = data && Option.getOrUndefined(data.next)
  const view: IssueEventView = search.panel === "events" ? "events" : "event"
  const mode: IssueEventMode =
    search.eventId === undefined ? "recommended" : search.eventId === first ? "first" : "latest"

  return (
    <>
      <IssueEventTabs
        view={view}
        projectId={projectId}
        copyAs={
          selectedEvent && (
            <IssueCopyAsMenu issue={issue} slug={projectSlug} event={selectedEvent} />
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
          if (nextMode === "recommended" || target !== undefined) {
            onSearchChange({ eventId: target })
          }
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
        <QueryPendingSkeleton />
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
        <EventBody
          event={eventQuery.data.selected.value}
          organizationId={organizationId}
          projectId={projectId}
          projectSlugs={projectSlugs}
          onShowTag={onShowTag}
        />
      )}
    </>
  )
}
