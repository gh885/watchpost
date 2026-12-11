import {
  EventSchema,
  GROUPING_STRATEGY,
  GroupingSourceSchema,
  LevelSchema,
  LocationSchema,
  RawEventSchema,
} from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues/model"
import { Schema } from "effect"

export const GroupingSchema = Schema.Struct({
  strategy: Schema.Literal(GROUPING_STRATEGY),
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
  environment: Schema.OptionFromNullOr(Schema.String),
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: EventSchema.fields.timestamp,
  received_at: Schema.Finite,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
  transaction: Schema.OptionFromNullOr(Schema.String),
  user_key: Schema.OptionFromNullOr(Schema.String),
  os: Schema.OptionFromNullOr(Schema.String),
  browser: Schema.OptionFromNullOr(Schema.String),
  device: Schema.OptionFromNullOr(Schema.String),
  url: Schema.OptionFromNullOr(Schema.String),
  trace_id: Schema.OptionFromNullOr(Schema.String),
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
