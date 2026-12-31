import { api, isPreviewableImageContentType } from "@watchpost/contract"
import { AttachmentStore, EventStore } from "@watchpost/eventstore/service"
import { Effect, Option } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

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
        Effect.fn("events.list")(function* ({ params: { projectId }, query }) {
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
        Effect.fn("events.raw")(function* ({ params: { projectId, eventId } }) {
          return (yield* store.get(projectId, eventId)).raw
        }),
      )
      .handle(
        "getEvent",
        Effect.fn("events.get")(function* ({ params: { projectId, eventId } }) {
          return yield* store.get(projectId, eventId)
        }),
      )
      .handle(
        "listEventAttachments",
        Effect.fn("events.listAttachments")(function* ({ params: { projectId, eventId } }) {
          return { attachments: yield* attachments.listByEvent(projectId, eventId) }
        }),
      )
      .handle(
        "getEventAttachment",
        Effect.fn("events.getAttachment")(function* ({
          params: { projectId, eventId, attachmentId },
        }) {
          return yield* attachments.get(projectId, eventId, attachmentId)
        }),
      )
      .handleRaw(
        "downloadEventAttachment",
        Effect.fn("events.downloadAttachment")(function* ({
          params: { projectId, eventId, attachmentId },
          query,
        }) {
          const { attachment, data } = yield* attachments.download(projectId, eventId, attachmentId)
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
        Effect.fn("events.deleteAttachment")(function* ({
          params: { projectId, eventId, attachmentId },
        }) {
          yield* attachments.remove(projectId, eventId, attachmentId)
          return { deleted: true }
        }),
      )
  }),
)
