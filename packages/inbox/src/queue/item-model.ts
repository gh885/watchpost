import { CHECKIN_ENVELOPE_STATUS_VALUES } from "@watchpost/envelope"
import { EventIdSchema, TraceIdSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const INGEST_ITEM_TYPE_VALUES = ["attachment", "feedback", "check_in"] as const
export const IngestItemTypeSchema = Schema.Literals(INGEST_ITEM_TYPE_VALUES)
export type IngestItemType = typeof IngestItemTypeSchema.Type

const optString = Schema.OptionFromNullOr(Schema.String)
const optInt = Schema.OptionFromNullOr(Schema.Int)

const IngestCheckInScheduleSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("crontab"),
    value: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("interval"),
    value: Schema.Int,
    unit: Schema.String,
  }),
])

const IngestCheckInMonitorConfigSchema = Schema.Struct({
  schedule: IngestCheckInScheduleSchema,
  checkin_margin: optInt,
  max_runtime: optInt,
  timezone: optString,
  failure_issue_threshold: optInt,
  recovery_threshold: optInt,
})

export const IngestAttachmentPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literal("attachment"),
  projectId: ProjectIdSchema,
  eventId: EventIdSchema,
  filename: Schema.String,
  attachmentType: Schema.String,
  contentType: optString,
  receivedAt: Schema.Finite,
})

export const IngestFeedbackPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literal("feedback"),
  projectId: ProjectIdSchema,
  eventId: EventIdSchema,
  associatedEventId: Schema.OptionFromNullOr(EventIdSchema),
  source: Schema.Literals(["feedback", "user_report"]),
  name: optString,
  email: optString,
  message: Schema.String,
  url: optString,
  environment: optString,
  release: optString,
  timestamp: Schema.Finite,
  receivedAt: Schema.Finite,
})

export const IngestCheckInPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literal("check_in"),
  projectId: ProjectIdSchema,
  monitorSlug: Schema.String,
  checkInId: optString,
  useLatest: Schema.Boolean,
  status: Schema.Literals(CHECKIN_ENVELOPE_STATUS_VALUES),
  environment: optString,
  durationMs: optInt,
  release: optString,
  traceId: Schema.OptionFromNullOr(TraceIdSchema),
  monitorConfig: Schema.OptionFromNullOr(IngestCheckInMonitorConfigSchema),
  receivedAt: Schema.Finite,
})

export const IngestItemPayloadSchema = Schema.Union([
  IngestAttachmentPayloadSchema,
  IngestFeedbackPayloadSchema,
  IngestCheckInPayloadSchema,
])
export type IngestItemPayload = typeof IngestItemPayloadSchema.Type
