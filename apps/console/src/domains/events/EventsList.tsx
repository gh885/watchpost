import { useInfiniteQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { useTranslation } from "react-i18next"
import { Button } from "@watchpost/ui"
import { QueryState } from "#/shared/query/QueryState.tsx"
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
  const events = query.data ?? []
  const retry = () => {
    void query.refetch()
  }
  if (query.isPending) return <QueryState pending />
  if (query.isLoadingError) return <QueryState error={query.error} onRetry={retry} />
  return (
    <>
      {query.isRefetchError ? (
        <div
          role="alert"
          className="mb-2 flex items-center justify-between gap-2 rounded-md border p-2 text-xs"
        >
          <span className="text-destructive">{tc("query.error")}</span>
          <Button variant="outline" size="xs" onClick={retry}>
            {tc("query.retry")}
          </Button>
        </div>
      ) : null}
      {events.length === 0 ? (
        <QueryState emptyTitle={t("empty.title")} emptyDescription={t("empty.description")} />
      ) : (
        <div className="overflow-hidden rounded-md border">
          <EventsTable events={events} projectId={projectId} />
        </div>
      )}
      {query.hasNextPage ? (
        <div className="flex justify-center p-4">
          <Button
            variant="outline"
            disabled={query.isFetchingNextPage}
            onClick={() => {
              void query.fetchNextPage()
            }}
          >
            {query.isFetchingNextPage ? tc("query.loading") : tc("query.loadMore")}
          </Button>
        </div>
      ) : null}
    </>
  )
}
