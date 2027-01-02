import { useQuery } from "@tanstack/react-query"
import type { EventId, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { eventQueries } from "#/domains/events/queries.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"

import { AttachmentList } from "./AttachmentList.tsx"
import { EventSection } from "./EventSection.tsx"

export function EventAttachmentsSection({
  projectId,
  eventId,
  canWrite = false,
}: {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly canWrite?: boolean
}) {
  const { t } = useTranslation("issues")
  const query = useQuery(eventQueries.attachments(projectId, eventId))
  if (query.isSuccess && query.data.attachments.length === 0) return null

  return (
    <EventSection id="attachments" title={t("detail.event.attachments")} persistKey="attachments">
      <QueryFallback query={query} />
      {query.isRefetchError && <RefetchErrorBanner onRetry={query.refetch} />}
      {query.data && (
        <AttachmentList
          projectId={projectId}
          attachments={query.data.attachments}
          canWrite={canWrite}
        />
      )}
    </EventSection>
  )
}
