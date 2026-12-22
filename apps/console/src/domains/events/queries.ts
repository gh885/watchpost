import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query"
import type { EventId, ListEventsArgs, ProjectId } from "@watchpost/contract"
import { Option } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { API_BASE_URL } from "#/shared/config.ts"
import { compact } from "#/shared/lib/object.ts"
import { initialCursor, projectScope } from "#/shared/query/queries.ts"

export const eventJsonUrl = (projectId: ProjectId, eventId: EventId) =>
  `${API_BASE_URL}/api/${projectId}/events/${eventId}/json`

export type EventFilters = Omit<ListEventsArgs["query"], "cursor" | "limit">

const fetchEventDetail =
  (projectId: ProjectId, eventId: EventId) =>
  ({ signal }: { readonly signal: AbortSignal }) =>
    runApi(
      (api) =>
        api.events.getEvent({
          params: { projectId, eventId },
        }),
      signal,
    )

export const eventQueries = {
  all: (projectId?: ProjectId) => [...projectScope(projectId), "events"] as const,
  lists: (projectId?: ProjectId) => [...eventQueries.all(projectId), "list"] as const,
  list: (projectId: ProjectId, filters: EventFilters = {}) => {
    const { issueId, ...rest } = filters
    return infiniteQueryOptions({
      queryKey: [...eventQueries.lists(projectId), filters] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.events.listEvents({
              params: { projectId },
              query: compact({
                ...rest,
                issueId,
                cursor: pageParam,
                limit: 50,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: (data) => [
        ...new Map(
          data.pages.flatMap((page) => page.events).map((event) => [event.event_id, event]),
        ).values(),
      ],
    })
  },
  details: (projectId?: ProjectId) => [...eventQueries.all(projectId), "detail"] as const,
  detail: (projectId: ProjectId, eventId: EventId) =>
    queryOptions({
      queryKey: [...eventQueries.details(projectId), eventId] as const,
      queryFn: fetchEventDetail(projectId, eventId),
    }),
  detailOptional: (projectId: ProjectId, eventId?: EventId) =>
    queryOptions({
      queryKey: [...eventQueries.details(projectId), eventId] as const,
      queryFn: eventId === undefined ? skipToken : fetchEventDetail(projectId, eventId),
    }),
}
