import {
  EventSchema,
  GroupingSourceSchema,
  LevelSchema,
  LocationSchema,
  RawEventSchema,
  TimestampSchema,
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
}).annotate({ identifier: "Grouping", title: "归组信息", description: "事件分组策略与结果" })

export type Grouping = typeof GroupingSchema.Type

export const EventSummarySchema = Schema.Struct({
  event_id: EventSchema.fields.event_id,
  issue_id: IssueIdSchema,
  type: EventSchema.fields.type,
  level: Schema.OptionFromNullOr(LevelSchema),
  environment: optionalString,
  release: optionalString,
  timestamp: EventSchema.fields.timestamp,
  received_at: TimestampSchema,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
  transaction: optionalString,
  user_key: optionalString,
  os: optionalString,
  browser: optionalString,
  device: optionalString,
  url: optionalString,
  trace_id: optionalString,
}).annotate({ identifier: "EventSummary", title: "事件摘要", description: "事件列表中的索引摘要" })

export type EventSummary = typeof EventSummarySchema.Type

export const StoredEventSchema = Schema.Struct({
  event: EventSchema,
  raw: RawEventSchema,
  issue_id: IssueIdSchema,
  received_at: TimestampSchema,
  config_revision: Schema.Int,
  grouping: GroupingSchema,
}).annotate({
  identifier: "StoredEvent",
  title: "已存事件",
  description: "事件正文、原文与归组元数据",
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
}).annotate({
  identifier: "TraceError",
  title: "Trace 错误",
  description: "Trace 关联的错误事件摘要",
})

export type TraceError = typeof TraceErrorSchema.Type
