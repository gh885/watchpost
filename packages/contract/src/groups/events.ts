import { RawEventSchema } from "@watchpost/events/interfaces"
import { EventAttachmentSchema, EventSummarySchema, StoredEventSchema } from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, eventSearchFields, validEventRange } from "../schema/filters.ts"
import { DeletedSchema, pageQueryFields, paginated } from "../schema/pagination.ts"
import {
  EventAttachmentParamsSchema,
  EventParamsSchema,
  ProjectParamsSchema,
} from "../schema/params.ts"

const listEventsQuery = Schema.Struct({
  ...eventFilterFields,
  ...eventSearchFields,
  ...pageQueryFields,
  issueId: Schema.optionalKey(IssueIdSchema),
}).check(validEventRange)

export const eventsGroup = HttpApiGroup.make("events")
  .add(
    HttpApiEndpoint.get("listEvents", "/", {
      params: ProjectParamsSchema,
      query: listEventsQuery,
      success: paginated("events", EventSummarySchema),
    }),
    HttpApiEndpoint.get("getEvent", "/:eventId", {
      params: EventParamsSchema,
      success: StoredEventSchema,
    }),
    HttpApiEndpoint.get("getRawEvent", "/:eventId/json", {
      params: EventParamsSchema,
      success: RawEventSchema,
    }),
    HttpApiEndpoint.get("listEventAttachments", "/:eventId/attachments", {
      params: EventParamsSchema,
      success: Schema.Struct({ attachments: Schema.Array(EventAttachmentSchema) }),
    }),
    HttpApiEndpoint.get("getEventAttachment", "/:eventId/attachments/:attachmentId", {
      params: EventAttachmentParamsSchema,
      success: EventAttachmentSchema,
    }),
    HttpApiEndpoint.get("downloadEventAttachment", "/:eventId/attachments/:attachmentId/download", {
      params: EventAttachmentParamsSchema,
      query: Schema.Struct({ inline: Schema.optionalKey(Schema.Literal("1")) }),
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array()),
    }),
    HttpApiEndpoint.delete("deleteEventAttachment", "/:eventId/attachments/:attachmentId", {
      params: EventAttachmentParamsSchema,
      success: DeletedSchema,
    }),
  )
  .prefix("/api/:projectId/events")
  .middleware(Authorization)
