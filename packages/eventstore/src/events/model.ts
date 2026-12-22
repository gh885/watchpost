import {
  EventSchema,
  GroupingSourceSchema,
  LevelSchema,
  LocationSchema,
  RawEventSchema,
} from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const optionalString = Schema.OptionFromNullOr(Schema.String)

export const GroupingSchema = Schema.Struct({
  strategy: Schema.String,
  source: GroupingSourceSchema,
  components: Schema.Array(Schema.String),
  hash: Schema.String,
})

export type Grouping = typeof GroupingSchema.Type

export const EventSummarySchema = Schema.Struct({
  event_id: EventSchema.fields.event_id,
  issue_id: IssueIdSchema,
  type: EventSchema.fields.type,
  level: Schema.OptionFromNullOr(LevelSchema),
  environment: optionalString,
  release: optionalString,
  timestamp: EventSchema.fields.timestamp,
  received_at: Schema.Finite,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
  transaction: optionalString,
  user_key: optionalString,
  os: optionalString,
  browser: optionalString,
  device: optionalString,
  url: optionalString,
  trace_id: optionalString,
})

export type EventSummary = typeof EventSummarySchema.Type

export const StoredEventSchema = Schema.Struct({
  event: EventSchema,
  raw: RawEventSchema,
  issue_id: IssueIdSchema,
  received_at: Schema.Finite,
  config_revision: Schema.Int,
  grouping: GroupingSchema,
})

export type StoredEvent = typeof StoredEventSchema.Type

export const TraceErrorSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event_id: EventSchema.fields.event_id,
  issue_id: IssueIdSchema,
  title: Schema.String,
  level: Schema.OptionFromNullOr(LevelSchema),
  timestamp: EventSchema.fields.timestamp,
  transaction: optionalString,
  span_id: optionalString,
})

export type TraceError = typeof TraceErrorSchema.Type
