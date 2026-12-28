import { Schema } from "effect"

export const PERFORMANCE_PROBLEM_TYPE_VALUES = [
  "performance_slow_db_query",
  "performance_n_plus_one_db_queries",
  "performance_consecutive_db_queries",
  "performance_n_plus_one_api_calls",
  "performance_consecutive_http",
  "performance_large_http_payload",
  "performance_render_blocking_asset_span",
  "performance_uncompressed_assets",
] as const

export const PerformanceProblemTypeSchema = Schema.Literals(PERFORMANCE_PROBLEM_TYPE_VALUES)
export type PerformanceProblemType = typeof PerformanceProblemTypeSchema.Type

export const PerformanceProblemEvidenceDisplaySchema = Schema.Struct({
  name: Schema.String,
  value: Schema.String,
  important: Schema.Boolean,
}).annotate({
  identifier: "PerformanceProblemEvidenceDisplay",
  title: "性能问题证据展示项",
  description: "性能问题展示的证据字段",
})
export type PerformanceProblemEvidenceDisplay = typeof PerformanceProblemEvidenceDisplaySchema.Type

export const PerformanceProblemEvidenceDataSchema = Schema.Struct({
  op: Schema.String,
  transaction_name: Schema.String,
  parent_span_ids: Schema.Array(Schema.String),
  cause_span_ids: Schema.Array(Schema.String),
  offender_span_ids: Schema.Array(Schema.String),
  repeating_spans: Schema.optionalKey(Schema.String),
  repeating_spans_compact: Schema.optionalKey(Schema.String),
  num_repeating_spans: Schema.optionalKey(Schema.Int),
  slow_span_duration: Schema.optionalKey(Schema.Finite),
  transaction_duration: Schema.optionalKey(Schema.Finite),
  fcp: Schema.optionalKey(Schema.Finite),
}).annotate({
  identifier: "PerformanceProblemEvidenceData",
  title: "性能问题证据数据",
  description: "性能问题证据的结构化数据",
})
export type PerformanceProblemEvidenceData = typeof PerformanceProblemEvidenceDataSchema.Type
