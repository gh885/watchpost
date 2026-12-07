import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import { EventIdSchema, IssueIdSchema, ProjectIdSchema, type Cursor } from "@watchpost/interfaces"
import { Schema } from "effect"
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
  userId: string | undefined,
  projectId: string,
  filters: EventFilters,
) {
  return infiniteQueryOptions({
    queryKey: ["events", userId, projectId, "list", filters],
    enabled: Boolean(projectId && userId),
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      request(
        (api) =>
          api.events.listEvents({
            params: { projectId: decodeProjectId(projectId) },
            query: {
              ...filters,
              issueId: filters.issueId === undefined ? undefined : decodeIssueId(filters.issueId),
              cursor: pageParam,
              limit: 50,
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor,
    select: (data) =>
      uniqueBy(
        data.pages.flatMap((page) => page.events),
        (event) => event.event_id,
      ),
  })
}

export function eventQueryOptions(userId: string | undefined, projectId: string, eventId: string) {
  return queryOptions({
    queryKey: ["events", userId, projectId, "detail", eventId],
    enabled: Boolean(projectId && eventId && userId),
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
