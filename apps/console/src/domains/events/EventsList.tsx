import { useSuspenseInfiniteQuery } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { LoadMoreButton, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { EventsTable } from "./EventsTable.tsx"
import { eventQueries, type EventFilters } from "./queries.ts"

export function EventsList({
  projectId,
  filters,
}: {
  readonly projectId: ProjectId
  readonly filters: EventFilters
}) {
  const { t } = useTranslation("events")
  const query = useSuspenseInfiniteQuery(eventQueries.list(projectId, filters))

  return (
    <div className="flex flex-col gap-4">
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
      {query.data.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="overflow-hidden rounded-md border">
            <EventsTable events={query.data} projectId={projectId} />
          </div>
          <LoadMoreButton query={query} />
        </>
      )}
    </div>
  )
}
