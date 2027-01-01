import { useInfiniteQuery, type UseInfiniteQueryResult } from "@tanstack/react-query"
import type { EventId, IssueId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { AttachmentList } from "#/domains/events/detail/AttachmentList.tsx"
import { FeedbackList } from "#/domains/events/detail/FeedbackList.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import { LoadMoreButton, QueryFallback } from "#/shared/query/QueryFeedback.tsx"

function PagedTabShell({
  query,
  loadMoreLabel,
  children,
}: {
  readonly query: UseInfiniteQueryResult<unknown, unknown>
  readonly loadMoreLabel: string
  readonly children: React.ReactNode
}) {
  if (query.data === undefined) return <QueryFallback query={query} />
  return (
    <div className="mt-2 flex flex-col gap-3">
      {children}
      <LoadMoreButton query={query} label={loadMoreLabel} />
    </div>
  )
}

export function IssueAttachmentsPanel({
  projectId,
  issueId,
  canWrite,
  onSelectEvent,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly canWrite: boolean
  readonly onSelectEvent: (eventId: EventId) => void
}) {
  const { t } = useTranslation("events")
  const query = useInfiniteQuery(issueQueries.attachments(projectId, issueId))
  const items = query.data?.pages.flatMap((page) => page.attachments) ?? []

  return (
    <PagedTabShell query={query} loadMoreLabel={t("attachments.loadMore")}>
      <AttachmentList
        projectId={projectId}
        attachments={items}
        canWrite={canWrite}
        showEvent
        onSelectEvent={onSelectEvent}
      />
    </PagedTabShell>
  )
}

export function IssueFeedbackPanel({
  projectId,
  issueId,
  canWrite,
  onSelectEvent,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly canWrite: boolean
  readonly onSelectEvent: (eventId: EventId) => void
}) {
  const { t } = useTranslation("events")
  const query = useInfiniteQuery(issueQueries.feedback(projectId, issueId))
  const items = query.data?.pages.flatMap((page) => page.feedback) ?? []

  return (
    <PagedTabShell query={query} loadMoreLabel={t("feedback.loadMore")}>
      <FeedbackList
        projectId={projectId}
        items={items}
        canWrite={canWrite}
        showIssueLink={false}
        onSelectEvent={onSelectEvent}
      />
    </PagedTabShell>
  )
}
