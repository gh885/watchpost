import { api, isPreviewableImageContentType } from "@watchpost/contract"
import { AttachmentStore, EventStore } from "@watchpost/eventstore/service"
import { Effect, Option } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import { requireProject } from "../auth/scopes.ts"
import { PageSize, eventFilters, pagedQuery } from "../http/pagination.ts"

const asciiFilenameFallback = (name: string): string => {
  const safe = name
    .replace(/[^\x20-\x7e]/gu, "_")
    .replaceAll('"', "")
    .replaceAll("\\", "_")
  return safe.length > 0 ? safe : "attachment"
}

const contentDispositionOf = (disposition: "inline" | "attachment", filename: string): string => {
  const fallback = asciiFilenameFallback(filename)
  const encoded = encodeURIComponent(filename)
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

export const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  Effect.gen(function* () {
    const store = yield* EventStore
    const attachments = yield* AttachmentStore
    const pageSize = yield* PageSize

    return handlers
      .handle(
        "listEvents",
        Effect.fn("events.list")(function* ({ query }) {
          const projectId = yield* requireProject("event:read")
          const page = yield* store.list(projectId, {
            ...eventFilters(query),
            ...pagedQuery(query, pageSize),
            issueId: Option.fromUndefinedOr(query.issueId),
          })
          return { events: page.items, nextCursor: page.nextCursor }
        }),
      )
      .handle(
        "getRawEvent",
        Effect.fn("events.raw")(function* ({ params }) {
          const projectId = yield* requireProject("event:read")
          yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
          return (yield* store.get(projectId, params.eventId)).raw
        }),
      )
      .handle(
        "getEvent",
        Effect.fn("events.get")(function* ({ params }) {
          const projectId = yield* requireProject("event:read")
          yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
          return yield* store.get(projectId, params.eventId)
        }),
      )
      .handle(
        "listEventAttachments",
        Effect.fn("events.listAttachments")(function* ({ params }) {
          const projectId = yield* requireProject("event:read")
          yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
          return { attachments: yield* attachments.listByEvent(projectId, params.eventId) }
        }),
      )
      .handle(
        "getEventAttachment",
        Effect.fn("events.getAttachment")(function* ({ params }) {
          const projectId = yield* requireProject("event:read")
          yield* Effect.annotateCurrentSpan({
            eventId: params.eventId,
            attachmentId: params.attachmentId,
          })
          return yield* attachments.get(projectId, params.eventId, params.attachmentId)
        }),
      )
      .handleRaw(
        "downloadEventAttachment",
        Effect.fn("events.downloadAttachment")(function* ({ params, query }) {
          const projectId = yield* requireProject("event:read")
          yield* Effect.annotateCurrentSpan({
            eventId: params.eventId,
            attachmentId: params.attachmentId,
          })
          const { attachment, data } = yield* attachments.download(
            projectId,
            params.eventId,
            params.attachmentId,
          )
          const inline =
            query.inline === "1" && isPreviewableImageContentType(attachment.content_type)
          return HttpServerResponse.uint8Array(data, {
            contentType: attachment.content_type,
            headers: {
              "content-disposition": contentDispositionOf(
                inline ? "inline" : "attachment",
                attachment.name,
              ),
              "x-content-type-options": "nosniff",
              "content-security-policy": "sandbox",
              "cache-control": "private, max-age=300",
            },
          })
        }),
      )
      .handle(
        "deleteEventAttachment",
        Effect.fn("events.deleteAttachment")(function* ({ params }) {
          const projectId = yield* requireProject("event:write")
          yield* Effect.annotateCurrentSpan({
            eventId: params.eventId,
            attachmentId: params.attachmentId,
          })
          yield* attachments.remove(projectId, params.eventId, params.attachmentId)
          return { deleted: true }
        }),
      )
  }),
)
