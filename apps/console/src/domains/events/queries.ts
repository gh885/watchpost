import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import { EventIdSchema, IssueIdSchema, ProjectIdSchema, type Cursor } from "@watchpost/interfaces"
import { Option, Schema } from "effect"
import { request } from "#/shared/api/client.ts"
import { uniqueBy } from "#/shared/lib/array.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)
const decodeEventId = Schema.decodeUnknownSync(EventIdSchema)
const decodeIssueId = Schema.decodeUnknownSync(IssueIdSchema)

export type EventFilters = {
  readonly issueId?: string
  readonly environment?: string
  readonly release?: string
  readonly start?: number
  readonly end?: number
}

export function eventsQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  filters: EventFilters,
) {
  const { issueId: filterIssueId, ...restFilters } = filters
  return infiniteQueryOptions({
    queryKey: ["events", Option.getOrUndefined(userId), projectId, "list", filters],
    enabled: Boolean(projectId && Option.isSome(userId)),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      request(
        (api) =>
          api.events.listEvents({
            params: { projectId: decodeProjectId(projectId) },
            query: {
              ...restFilters,
              ...(filterIssueId === undefined ? {} : { issueId: decodeIssueId(filterIssueId) }),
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

export function eventQueryOptions(
  userId: Option.Option<string>,
  projectId: string,
  eventId: string,
) {
  return queryOptions({
    queryKey: ["events", Option.getOrUndefined(userId), projectId, "detail", eventId],
    enabled: Boolean(projectId && eventId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.events.getEvent({
            params: { projectId: decodeProjectId(projectId), eventId: decodeEventId(eventId) },
          }),
        signal,
      ),
  })
}
