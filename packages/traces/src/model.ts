import {
  EventIdSchema,
  SpanIdSchema,
  TimestampSchema,
  TraceIdSchema,
  type SpanId,
  type TraceId,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export { SpanIdSchema, TraceIdSchema, type SpanId, type TraceId }

const optionalString = Schema.OptionFromNullOr(Schema.String)
const optionalFinite = Schema.OptionFromNullOr(Schema.Finite)

export const TRANSACTION_SORT_VALUES = [
  "count",
  "tpm",
  "p50",
  "p75",
  "p95",
  "p99",
  "avg",
  "failure_rate",
  "apdex",
  "user_misery",
  "users",
] as const
export const TransactionSortSchema = Schema.Literals(TRANSACTION_SORT_VALUES)
export type TransactionSort = typeof TransactionSortSchema.Type

export const TRANSACTION_EVENT_SORT_VALUES = ["timestamp", "duration"] as const
export const TransactionEventSortSchema = Schema.Literals(TRANSACTION_EVENT_SORT_VALUES)
export type TransactionEventSort = typeof TransactionEventSortSchema.Type

export const SORT_DIRECTION_VALUES = ["asc", "desc"] as const
export const SortDirectionSchema = Schema.Literals(SORT_DIRECTION_VALUES)
export type SortDirection = typeof SortDirectionSchema.Type

export const WEB_VITAL_KEY_VALUES = ["lcp", "fcp", "cls", "inp", "ttfb"] as const
export const WebVitalKeySchema = Schema.Literals(WEB_VITAL_KEY_VALUES)
export type WebVitalKey = typeof WebVitalKeySchema.Type

export const TraceSpanSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  span_id: SpanIdSchema,
  parent_span_id: Schema.OptionFromNullOr(SpanIdSchema),
  transaction_event_id: EventIdSchema,
  is_transaction: Schema.Boolean,
  op: optionalString,
  description: optionalString,
  start_timestamp: TimestampSchema,
  end_timestamp: TimestampSchema,
  status: optionalString,
  tags: Schema.Record(Schema.String, Schema.String),
  measurements: Schema.Record(Schema.String, Schema.Finite),
  release: optionalString,
  environment: optionalString,
}).annotate({
  identifier: "TraceSpan",
  title: "Trace Span",
  description: "已持久化的 Trace Span 数据",
})
export type TraceSpan = typeof TraceSpanSchema.Type

export const TransactionOverviewSchema = Schema.Struct({
  count: Schema.Int,
  tpm: Schema.Finite,
  avg: Schema.Finite,
  p50: Schema.Finite,
  p75: Schema.Finite,
  p95: Schema.Finite,
  p99: Schema.Finite,
  failure_count: Schema.Int,
  failure_rate: Schema.Finite,
  apdex: Schema.Finite,
  user_count: Schema.Int,
  user_misery: Schema.Finite,
}).annotate({
  identifier: "TransactionOverview",
  title: "事务概览",
  description: "事务性能指标的聚合概览",
})
export type TransactionOverview = typeof TransactionOverviewSchema.Type

export const TransactionSummaryItemSchema = Schema.Struct({
  transaction: Schema.String,
  op: optionalString,
  ...TransactionOverviewSchema.fields,
}).annotate({
  identifier: "TransactionSummaryItem",
  title: "事务摘要项",
  description: "按事务聚合的性能指标",
})
export type TransactionSummaryItem = typeof TransactionSummaryItemSchema.Type

export const WebVitalSummarySchema = Schema.Struct({
  key: WebVitalKeySchema,
  count: Schema.Int,
  p75: Schema.Finite,
  good: Schema.Int,
  meh: Schema.Int,
  poor: Schema.Int,
}).annotate({
  identifier: "WebVitalSummary",
  title: "Web 关键指标摘要",
  description: "Web Vitals 的分布摘要",
})
export type WebVitalSummary = typeof WebVitalSummarySchema.Type

export const PerformanceBucketSchema = Schema.Struct({
  timestamp: TimestampSchema,
  count: Schema.Int,
  tpm: Schema.Finite,
  avg: Schema.Finite,
  p50: Schema.Finite,
  p75: Schema.Finite,
  p95: Schema.Finite,
  p99: Schema.Finite,
  failure_count: Schema.Int,
  failure_rate: Schema.Finite,
  incomplete: Schema.Boolean,
}).annotate({
  identifier: "PerformanceBucket",
  title: "性能分桶",
  description: "时间桶内的性能统计",
})
export type PerformanceBucket = typeof PerformanceBucketSchema.Type

export const TransactionStatsSchema = Schema.Struct({
  start: TimestampSchema,
  end: TimestampSchema,
  interval_seconds: Schema.Int,
  overview: TransactionOverviewSchema,
  vitals: Schema.Array(WebVitalSummarySchema),
  series: Schema.Array(PerformanceBucketSchema),
}).annotate({
  identifier: "TransactionStats",
  title: "事务统计",
  description: "事务性能概览、Web Vitals 与时间序列",
})
export type TransactionStats = typeof TransactionStatsSchema.Type

export const TransactionEventItemSchema = Schema.Struct({
  event_id: EventIdSchema,
  trace_id: TraceIdSchema,
  span_id: SpanIdSchema,
  transaction: Schema.String,
  op: optionalString,
  status: optionalString,
  start_timestamp: TimestampSchema,
  end_timestamp: TimestampSchema,
  duration_ms: Schema.Finite,
  release: optionalString,
  environment: optionalString,
  user_key: optionalString,
  measurements: Schema.Record(Schema.String, Schema.Finite),
}).annotate({
  identifier: "TransactionEventItem",
  title: "事务事件项",
  description: "事务事件列表中的单条记录",
})
export type TransactionEventItem = typeof TransactionEventItemSchema.Type

export const TraceBreakdownSchema = Schema.Struct({
  op: optionalString,
  is_root: Schema.Boolean,
  slice_start: Schema.Int,
  slice_end: Schema.Int,
  slice_width: Schema.Int,
  duration_ms: Schema.Finite,
}).annotate({
  identifier: "TraceBreakdown",
  title: "Trace 耗时拆分",
  description: "Trace 中按操作拆分的耗时片段",
})
export type TraceBreakdown = typeof TraceBreakdownSchema.Type

export const TraceSummaryItemSchema = Schema.Struct({
  trace_id: TraceIdSchema,
  projects: Schema.Array(ProjectIdSchema),
  name: optionalString,
  op: optionalString,
  status: optionalString,
  start_timestamp: TimestampSchema,
  end_timestamp: TimestampSchema,
  duration_ms: Schema.Finite,
  root_duration_ms: optionalFinite,
  span_count: Schema.Int,
  error_count: Schema.Int,
  release: optionalString,
  environment: optionalString,
  breakdowns: Schema.Array(TraceBreakdownSchema),
}).annotate({
  identifier: "TraceSummaryItem",
  title: "Trace 摘要项",
  description: "Trace 列表中的单条摘要",
})
export type TraceSummaryItem = typeof TraceSummaryItemSchema.Type
