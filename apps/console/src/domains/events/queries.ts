import { infiniteQueryOptions, queryOptions, skipToken } from "@tanstack/react-query"
import type {
  AttachmentId,
  EventId,
  FeedbackId,
  FeedbackStatus,
  ListEventsArgs,
  ListFeedbackArgs,
  ProjectId,
} from "@watchpost/contract"
import { Option } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { API_BASE_URL } from "#/shared/config.ts"
import { resolveRangeWindow } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { dedupePages, hasId, initialCursor, projectScope } from "#/shared/query/queries.ts"

export const eventJsonUrl = (projectId: ProjectId, eventId: EventId) =>
  `${API_BASE_URL}/api/${projectId}/events/${eventId}/json`

export const eventAttachmentDownloadUrl = (
  projectId: ProjectId,
  eventId: EventId,
  attachmentId: AttachmentId,
  inline = false,
) =>
  `${API_BASE_URL}/api/${projectId}/events/${eventId}/attachments/${attachmentId}/download${inline ? "?inline=1" : ""}`

export type EventFilters = Omit<ListEventsArgs["query"], "cursor" | "limit">
export type FeedbackFilters = Omit<ListFeedbackArgs["query"], "cursor" | "limit"> & {
  readonly range: string
}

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
      select: (data) =>
        dedupePages(
          data.pages,
          (page) => page.events,
          (event) => event.event_id,
        ),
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
  attachments: (projectId?: ProjectId, eventId?: EventId, enabled = true) =>
    queryOptions({
      queryKey: [...eventQueries.details(projectId), eventId, "attachments"] as const,
      queryFn:
        enabled && hasId(projectId) && hasId(eventId)
          ? ({ signal }) =>
              runApi(
                (api) => api.events.listEventAttachments({ params: { projectId, eventId } }),
                signal,
              )
          : skipToken,
    }),
}

export const feedbackQueries = {
  all: (projectId?: ProjectId) => [...projectScope(projectId), "feedback"] as const,
  lists: (projectId?: ProjectId) => [...feedbackQueries.all(projectId), "list"] as const,
  list: (projectId: ProjectId, filters: FeedbackFilters) =>
    infiniteQueryOptions({
      queryKey: [...feedbackQueries.lists(projectId), filters] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) => {
        const { range, start, end, ...rest } = filters
        const window = resolveRangeWindow(range, start, end)
        return runApi(
          (api) =>
            api.feedback.listFeedback({
              params: { projectId },
              query: compact({ ...rest, ...window, cursor: pageParam, limit: 25 }),
            }),
          signal,
        )
      },
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: (data) =>
        dedupePages(
          data.pages,
          (page) => page.feedback,
          (item) => item.id,
        ),
    }),
}

export function useDeleteEventAttachment(projectId: ProjectId) {
  return useInvalidatingMutation(
    ({
      eventId,
      attachmentId,
    }: {
      readonly eventId: EventId
      readonly attachmentId: AttachmentId
    }) =>
      runApi((api) =>
        api.events.deleteEventAttachment({ params: { projectId, eventId, attachmentId } }),
      ),
    () => [projectScope(projectId)],
  )
}

export function useUpdateFeedbackStatus(projectId: ProjectId) {
  return useInvalidatingMutation(
    ({
      feedbackId,
      status,
    }: {
      readonly feedbackId: FeedbackId
      readonly status: FeedbackStatus
    }) =>
      runApi((api) =>
        api.feedback.updateFeedbackStatus({
          params: { projectId, feedbackId },
          payload: { status },
        }),
      ),
    () => [projectScope(projectId)],
  )
}

export function useDeleteFeedback(projectId: ProjectId) {
  return useInvalidatingMutation(
    (feedbackId: FeedbackId) =>
      runApi((api) => api.feedback.deleteFeedback({ params: { projectId, feedbackId } })),
    () => [projectScope(projectId)],
  )
}
