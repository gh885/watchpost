import { useQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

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
  issueEventQueryOptions,
  issueQueryOptions,
  type IssueDetailFilters,
} from "#/domains/issues/queries.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search.ts"
import { useOrganizationMembers, type OrganizationMember } from "#/domains/organizations/queries.ts"
import type { Issue, StoredEvent } from "#/shared/api/client.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

type IssueEventSelection = {
  readonly event?: StoredEvent | undefined
  readonly first?: string | undefined
  readonly latest?: string | undefined
  readonly previous?: string | undefined
  readonly next?: string | undefined
}

type EventState = {
  readonly pending: boolean
  readonly error: unknown
  readonly selection: IssueEventSelection
}

function edgeId(edge: Option.Option<{ readonly eventId: string }>): string | undefined {
  return Option.getOrUndefined(edge)?.eventId
}

function IssueDetailView({
  issue,
  project,
  period,
  event,
  members,
  userId,
  canWrite,
  filters,
  search,
  onSearchChange,
  onSelectEvent,
  onRetryEvent,
}: {
  readonly issue: Issue
  readonly project: IssueProject
  readonly period: string
  readonly event: EventState
  readonly members: readonly OrganizationMember[]
  readonly userId: Option.Option<string>
  readonly canWrite: boolean
  readonly filters: IssueDetailFilters
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly onSelectEvent: (eventId: string) => void
  readonly onRetryEvent: () => void
}) {
  const { t } = useTranslation("issues")
  const { selection } = event
  const [asideOpen, toggleAside] = useAsideOpen()
  const view: IssueEventView = search.panel === "events" ? "events" : "event"
  const mode: IssueEventMode =
    search.eventId === undefined
      ? "recommended"
      : search.eventId === selection.first
        ? "first"
        : "latest"
  return (
    <div className="console-issue-detail">
      <IssueDetailHeader
        issue={issue}
        project={project}
        period={period}
        members={members}
        userId={userId}
        canWrite={canWrite}
        onShowEvents={() => {
          onSearchChange({ panel: "events" })
        }}
        onShowUsers={() => {
          onSearchChange({ drawer: "distributions", tagKey: "user", tagSort: "-count" })
        }}
      />
      <div className="console-issue-detail-body">
        <div className="console-issue-detail-main">
          <IssueDetailToolbar
            userId={userId}
            projectId={project.projectId}
            search={search}
            onSearchChange={onSearchChange}
            asideOpen={asideOpen}
            onToggleAside={toggleAside}
          />
          <IssueRetentionNotice start={filters.start} />
          <div className="console-issue-detail-overview">
            <IssueEventVolume volume={demoDetailSections.volume} />
            <IssueTagsPanel
              userId={userId}
              projectId={project.projectId}
              issueId={issue.id}
              environment={search.environment}
              start={filters.start}
              end={filters.end}
              onShowAll={() => {
                onSearchChange({ drawer: "distributions", tagKey: undefined, tagSort: "-count" })
              }}
            />
          </div>
          <IssueEventTabs
            view={view}
            projectId={project.projectId}
            copyAs={
              selection.event === undefined ? null : (
                <IssueCopyAsMenu issue={issue} slug={project.slug} event={selection.event} />
              )
            }
            first={selection.first}
            latest={selection.latest}
            previous={selection.previous}
            next={selection.next}
            selected={selection.event?.event.event_id}
            mode={mode}
            onSelect={onSelectEvent}
            onViewChange={(next) => {
              onSearchChange({ panel: next === "events" ? "events" : undefined })
            }}
            onModeChange={(next) => {
              if (next === "recommended") onSearchChange({ eventId: undefined })
              if (next === "first" && selection.first !== undefined) onSelectEvent(selection.first)
              if (next === "latest" && selection.latest !== undefined)
                onSelectEvent(selection.latest)
            }}
          />
          {view === "events" ? (
            <IssueEventsTable
              userId={userId}
              projectId={project.projectId}
              issueId={issue.id}
              filters={filters}
              selected={selection.event?.event.event_id}
              onSelect={(eventId) => {
                onSearchChange({ eventId, panel: undefined })
              }}
            />
          ) : event.pending ? (
            <QueryState pending />
          ) : event.error !== null && event.error !== undefined ? (
            <QueryState error={event.error} onRetry={onRetryEvent} />
          ) : selection.event === undefined ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("detail.body.noEvent")}</EmptyTitle>
                <EmptyDescription>{t("detail.body.noEventDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <IssueEventBody
              event={selection.event}
              projectId={project.projectId}
              onShowTag={(tagKey) => {
                onSearchChange({ drawer: "distributions", tagKey, tagSort: "-count" })
              }}
            />
          )}
        </div>
        {asideOpen ? <IssueDetailRail issue={issue} projectId={project.projectId} /> : null}
      </div>
      {search.drawer === "distributions" ? (
        <IssueTagDrawer
          userId={userId}
          projectId={project.projectId}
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
      ) : null}
    </div>
  )
}

export function IssueDetailShell({
  issueId,
  project,
  organizationId,
  userId,
  canWrite,
  search,
  onSearchChange,
}: {
  readonly issueId: string
  readonly project: IssueProject
  readonly organizationId: string | undefined
  readonly userId: Option.Option<string>
  readonly canWrite: boolean
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
}) {
  const projectId = project.projectId
  const window = resolveRangeWindow(search.range, search.start, search.end)
  const filters: IssueDetailFilters = {
    ...(search.environment === undefined ? {} : { environment: search.environment }),
    ...window,
  }
  const issueQuery = useQuery(issueQueryOptions(userId, projectId, issueId, filters))
  const eventQuery = useQuery(
    issueEventQueryOptions(userId, projectId, issueId, {
      ...filters,
      ...(search.eventId === undefined ? {} : { eventId: search.eventId }),
    }),
  )
  const members = useOrganizationMembers(Option.fromUndefinedOr(organizationId))

  if (issueQuery.isPending) return <QueryState pending />
  if (issueQuery.isError)
    return (
      <QueryState
        error={issueQuery.error}
        onRetry={() => {
          void issueQuery.refetch()
        }}
      />
    )

  const data = eventQuery.data
  const selection: IssueEventSelection =
    data === undefined
      ? {}
      : {
          event: Option.getOrUndefined(data.selected),
          first: edgeId(data.first),
          latest: edgeId(data.latest),
          previous: Option.getOrUndefined(data.previous),
          next: Option.getOrUndefined(data.next),
        }

  return (
    <IssueDetailView
      issue={issueQuery.data}
      project={project}
      period={search.range ?? "30d"}
      event={{ pending: eventQuery.isPending, error: eventQuery.error, selection }}
      members={members.data ?? []}
      userId={userId}
      canWrite={canWrite}
      filters={filters}
      search={search}
      onSearchChange={onSearchChange}
      onSelectEvent={(eventId) => {
        onSearchChange({ eventId })
      }}
      onRetryEvent={() => {
        void eventQuery.refetch()
      }}
    />
  )
}
