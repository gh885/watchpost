import { useInfiniteQuery } from "@tanstack/react-query"
import type { EventId, IssueId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { AttachmentList } from "#/domains/events/detail/AttachmentList.tsx"
import { FeedbackList } from "#/domains/events/detail/FeedbackList.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import { LoadMoreButton, QueryError, QueryPendingSkeleton } from "#/shared/query/QueryFeedback.tsx"

type PagedTabQuery = {
  readonly isPending: boolean
  readonly isLoadingError: boolean
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly refetch: () => unknown
  readonly fetchNextPage: () => unknown
}

function PagedTabShell({
  query,
  loadMoreLabel,
  children,
}: {
  readonly query: PagedTabQuery
  readonly loadMoreLabel: string
  readonly children: React.ReactNode
}) {
  if (query.isPending) return <QueryPendingSkeleton />
  if (query.isLoadingError) {
    return (
      <QueryError
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }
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
