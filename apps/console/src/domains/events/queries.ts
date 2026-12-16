import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import type { Cursor, ListEventsArgs } from "@watchpost/contract"
import { Option } from "effect"

import { callApi } from "#/shared/api/client.ts"
import { decodeEventId, decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { uniqueBy } from "#/shared/lib/array.ts"

export type EventFilters = Omit<ListEventsArgs["query"], "cursor" | "limit">

export const eventsQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  filters: EventFilters,
) => {
  const { issueId, ...rest } = filters
  return infiniteQueryOptions({
    queryKey: ["events", Option.getOrUndefined(userId), projectId, "list", filters] as const,
    enabled: Boolean(projectId && Option.isSome(userId)),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.events.listEvents({
            params: { projectId: decodeProjectId(projectId) },
            query: {
              ...rest,
              ...(issueId === undefined ? {} : { issueId: decodeIssueId(issueId) }),
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
              limit: 50,
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    select: (data) =>
      uniqueBy(
        data.pages.flatMap((page) => page.events),
        (event) => event.event_id,
      ),
  })
}

export const eventQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  eventId: string,
) =>
  queryOptions({
    queryKey: ["events", Option.getOrUndefined(userId), projectId, "detail", eventId] as const,
    enabled: Boolean(projectId && eventId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.events.getEvent({
            params: { projectId: decodeProjectId(projectId), eventId: decodeEventId(eventId) },
          }),
        signal,
      ),
  })
