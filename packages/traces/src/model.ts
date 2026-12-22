import {
  EventIdSchema,
  SpanIdSchema,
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
  start_timestamp: Schema.Finite,
  end_timestamp: Schema.Finite,
  status: optionalString,
  tags: Schema.Record(Schema.String, Schema.String),
  measurements: Schema.Record(Schema.String, Schema.Finite),
  release: optionalString,
  environment: optionalString,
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
})
export type TransactionOverview = typeof TransactionOverviewSchema.Type

export const TransactionSummaryItemSchema = Schema.Struct({
  transaction: Schema.String,
  op: optionalString,
  ...TransactionOverviewSchema.fields,
})
export type TransactionSummaryItem = typeof TransactionSummaryItemSchema.Type

export const WebVitalSummarySchema = Schema.Struct({
  key: WebVitalKeySchema,
  count: Schema.Int,
  p75: Schema.Finite,
  good: Schema.Int,
  meh: Schema.Int,
  poor: Schema.Int,
})
export type WebVitalSummary = typeof WebVitalSummarySchema.Type

export const PerformanceBucketSchema = Schema.Struct({
  timestamp: Schema.Int,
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
})
export type PerformanceBucket = typeof PerformanceBucketSchema.Type

export const TransactionStatsSchema = Schema.Struct({
  start: Schema.Int,
  end: Schema.Int,
  interval_seconds: Schema.Int,
  overview: TransactionOverviewSchema,
  vitals: Schema.Array(WebVitalSummarySchema),
  series: Schema.Array(PerformanceBucketSchema),
})
export type TransactionStats = typeof TransactionStatsSchema.Type

export const TransactionEventItemSchema = Schema.Struct({
  event_id: EventIdSchema,
  trace_id: TraceIdSchema,
  span_id: SpanIdSchema,
  transaction: Schema.String,
  op: optionalString,
  status: optionalString,
  start_timestamp: Schema.Finite,
  end_timestamp: Schema.Finite,
  duration_ms: Schema.Finite,
  release: optionalString,
  environment: optionalString,
  user_key: optionalString,
  measurements: Schema.Record(Schema.String, Schema.Finite),
})
export type TransactionEventItem = typeof TransactionEventItemSchema.Type

export const TraceBreakdownSchema = Schema.Struct({
  op: optionalString,
  is_root: Schema.Boolean,
  slice_start: Schema.Int,
  slice_end: Schema.Int,
  slice_width: Schema.Int,
  duration_ms: Schema.Finite,
})
export type TraceBreakdown = typeof TraceBreakdownSchema.Type

export const TraceSummaryItemSchema = Schema.Struct({
  trace_id: TraceIdSchema,
  projects: Schema.Array(ProjectIdSchema),
  name: optionalString,
  op: optionalString,
  status: optionalString,
  start_timestamp: Schema.Finite,
  end_timestamp: Schema.Finite,
  duration_ms: Schema.Finite,
  root_duration_ms: optionalFinite,
  span_count: Schema.Int,
  error_count: Schema.Int,
  release: optionalString,
  environment: optionalString,
  breakdowns: Schema.Array(TraceBreakdownSchema),
})
export type TraceSummaryItem = typeof TraceSummaryItemSchema.Type
