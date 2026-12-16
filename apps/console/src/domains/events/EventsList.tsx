import { useInfiniteQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { LoadMoreButton, QueryBoundary, RefetchErrorBanner } from "#/shared/query/QueryState.tsx"

import { EventsTable } from "./EventsTable.tsx"
import { eventsQueryOptions, type EventFilters } from "./queries.ts"

export function EventsList({
  userId,
  projectId,
  filters,
}: {
  readonly userId: string | undefined
  readonly projectId: string
  readonly filters: EventFilters
}) {
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")
  const query = useInfiniteQuery(
    eventsQueryOptions(Option.fromUndefinedOr(userId), projectId, filters),
  )

  return (
    <div className="flex flex-col gap-4">
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => void query.refetch()} />}
      <QueryBoundary
        query={{ ...query, isError: query.isLoadingError }}
        isEmpty={(events) => events.length === 0}
        emptyTitle={t("empty.title")}
        emptyDescription={t("empty.description")}
      >
        {(events) => (
          <>
            <div className="overflow-hidden rounded-md border">
              <EventsTable events={events} projectId={projectId} />
            </div>
            <LoadMoreButton
              hasNextPage={query.hasNextPage}
              isFetchingNextPage={query.isFetchingNextPage}
              onLoadMore={() => void query.fetchNextPage()}
              label={tc("query.loadMore")}
            />
          </>
        )}
      </QueryBoundary>
    </div>
  )
}
