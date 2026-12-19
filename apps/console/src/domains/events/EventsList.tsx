import { useSuspenseInfiniteQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { LoadMoreButton } from "#/shared/query/feedback.tsx"
import { Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

import { EventsTable } from "./EventsTable.tsx"
import { eventQueries, type EventFilters } from "./queries.ts"

export function EventsList({
  projectId,
  filters,
}: {
  readonly projectId: string
  readonly filters: EventFilters
}) {
  const { t } = useTranslation("events")
  const { t: tc } = useTranslation("common")
  const query = useSuspenseInfiniteQuery(eventQueries.list(projectId, filters))

  return (
    <div className="flex flex-col gap-4">
      {query.isRefetchError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 border-b bg-card px-4 py-2 text-sm text-destructive"
        >
          <span>{tc("query.errorDescription")}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void query.refetch()
            }}
          >
            {tc("query.retry")}
          </Button>
        </div>
      )}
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
