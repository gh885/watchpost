import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query"
import type { Cursor, ListEventsArgs } from "@watchpost/contract"
import { Effect, Option } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeEventId, decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { uniqueBy } from "#/shared/lib/array.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

export type EventFilters = Omit<ListEventsArgs["query"], "cursor" | "limit">

export const eventQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "events"] as const,
  lists: (projectId?: string) => [...eventQueries.all(projectId), "list"] as const,
  list: (projectId?: string, filters: EventFilters = {}) => {
    const { issueId, ...rest } = filters
    return infiniteQueryOptions({
      queryKey: [...eventQueries.lists(projectId), filters] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn: hasId(projectId)
        ? ({ pageParam, signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.events.listEvents({
                  params: { projectId: decodeProjectId(projectId) },
                  query: {
                    ...rest,
                    ...(issueId === undefined ? {} : { issueId: decodeIssueId(issueId) }),
                    ...(pageParam === undefined ? {} : { cursor: pageParam }),
                    limit: 50,
                  },
                }),
              ),
              { signal },
            )
        : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: (data) =>
        uniqueBy(
          data.pages.flatMap((page) => page.events),
          (event) => event.event_id,
        ),
    })
  },
  details: (projectId?: string) => [...eventQueries.all(projectId), "detail"] as const,
  detail: (projectId?: string, eventId?: string) =>
    queryOptions({
      queryKey: [...eventQueries.details(projectId), eventId] as const,
      queryFn:
        hasId(projectId) && hasId(eventId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.events.getEvent({
                    params: {
                      projectId: decodeProjectId(projectId),
                      eventId: decodeEventId(eventId),
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
    }),
}
