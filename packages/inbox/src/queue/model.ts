import { CHECKIN_ENVELOPE_STATUS_VALUES } from "@watchpost/envelope"
import {
  CheckInMonitorConfigSchema,
  EventIdSchema,
  ProjectEventSchema,
  TimestampSchema,
  TraceIdSchema,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const EVENT_TOPIC_VALUES = ["error", "transaction"] as const
export const EventTopicSchema = Schema.Literals(EVENT_TOPIC_VALUES)
export type EventTopic = typeof EventTopicSchema.Type

export const topicOfEventType = (type: string): EventTopic =>
  type === "transaction" ? "transaction" : "error"

export const EventPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  event: ProjectEventSchema,
  receivedAt: TimestampSchema,
  projectRoot: Schema.optionalKey(Schema.String),
  configRevision: Schema.Int.check(Schema.isGreaterThan(0)),
})

export type EventPayload = typeof EventPayloadSchema.Type

export const INGEST_ITEM_TYPE_VALUES = ["attachment", "feedback", "check_in"] as const
export const IngestItemTypeSchema = Schema.Literals(INGEST_ITEM_TYPE_VALUES)
export type IngestItemType = typeof IngestItemTypeSchema.Type

const optString = Schema.OptionFromNullOr(Schema.String)
const optInt = Schema.OptionFromNullOr(Schema.Int)

export const IngestAttachmentPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  kind: Schema.Literal("attachment"),
  projectId: ProjectIdSchema,
  eventId: EventIdSchema,
  filename: Schema.String,
  attachmentType: Schema.String,
  contentType: optString,
  receivedAt: TimestampSchema,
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
  timestamp: TimestampSchema,
  receivedAt: TimestampSchema,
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
  monitorConfig: Schema.OptionFromNullOr(CheckInMonitorConfigSchema),
  receivedAt: TimestampSchema,
})

export const IngestItemPayloadSchema = Schema.Union([
  IngestAttachmentPayloadSchema,
  IngestFeedbackPayloadSchema,
  IngestCheckInPayloadSchema,
]).pipe(Schema.toTaggedUnion("kind"))
export type IngestItemPayload = typeof IngestItemPayloadSchema.Type
