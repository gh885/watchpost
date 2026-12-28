import type {
  PerformanceProblemEvidenceData,
  PerformanceProblemEvidenceDisplay,
  PerformanceProblemType,
} from "@watchpost/events/interfaces"
import { type Option } from "effect"

export const PERFORMANCE_GROUPING_STRATEGY = "performance:2026-12-21"

export const PERFORMANCE_PROBLEM_TITLES: Readonly<Record<PerformanceProblemType, string>> = {
  performance_slow_db_query: "Slow DB Query",
  performance_n_plus_one_db_queries: "N+1 Query",
  performance_consecutive_db_queries: "Consecutive DB Queries",
  performance_n_plus_one_api_calls: "N+1 API Call",
  performance_consecutive_http: "Consecutive HTTP",
  performance_large_http_payload: "Large HTTP payload",
  performance_render_blocking_asset_span: "Large Render Blocking Asset",
  performance_uncompressed_assets: "Uncompressed Asset",
}

export type DetectedPerformanceProblem = {
  readonly type: PerformanceProblemType
  readonly title: string
  readonly subtitle: string
  readonly fingerprint: string
  readonly op: string
  readonly evidenceData: PerformanceProblemEvidenceData
  readonly evidenceDisplay: readonly PerformanceProblemEvidenceDisplay[]
}

export type RawSpan = {
  readonly spanId: string
  readonly parentSpanId: Option.Option<string>
  readonly op: string
  readonly description: string
  readonly startTimestamp: number
  readonly timestamp: number
  readonly data: Readonly<Record<string, unknown>>
  readonly hash: string
}

export type PreparedTransaction = {
  readonly rootSpan: Option.Option<RawSpan>
  readonly spans: readonly RawSpan[]
  readonly transactionName: string
  readonly transactionOp: Option.Option<string>
  readonly transactionStart: number
  readonly transactionDurationMs: number
  readonly fcpMs: Option.Option<number>
  readonly isBrowser: boolean
}
