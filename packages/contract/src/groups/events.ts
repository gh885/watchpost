import { RawEventSchema } from "@watchpost/events/interfaces"
import { EventAttachmentSchema, EventSummarySchema, StoredEventSchema } from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope } from "../authorization.ts"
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
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出事件"),
    HttpApiEndpoint.get("getEvent", "/:eventId", {
      params: EventParamsSchema,
      success: StoredEventSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取事件详情"),
    HttpApiEndpoint.get("getRawEvent", "/:eventId/json", {
      params: EventParamsSchema,
      success: RawEventSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取原始事件 JSON"),
    HttpApiEndpoint.get("listEventAttachments", "/:eventId/attachments", {
      params: EventParamsSchema,
      success: Schema.Struct({ attachments: Schema.Array(EventAttachmentSchema) }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出事件附件"),
    HttpApiEndpoint.get("getEventAttachment", "/:eventId/attachments/:attachmentId", {
      params: EventAttachmentParamsSchema,
      success: EventAttachmentSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取事件附件元数据"),
    HttpApiEndpoint.get("downloadEventAttachment", "/:eventId/attachments/:attachmentId/download", {
      params: EventAttachmentParamsSchema,
      query: Schema.Struct({ inline: Schema.optionalKey(Schema.Literal("1")) }),
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array()),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "下载事件附件"),
    HttpApiEndpoint.delete("deleteEventAttachment", "/:eventId/attachments/:attachmentId", {
      params: EventAttachmentParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "删除事件附件"),
  )
  .prefix("/api/:projectId/events")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "事件")
  .annotate(OpenApi.Description, "事件查询、原始载荷与附件")
