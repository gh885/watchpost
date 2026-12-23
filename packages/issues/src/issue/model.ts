import {
  EventIdSchema,
  EventTypeSchema,
  LevelSchema,
  LocationSchema,
  TraceIdSchema,
  type Location,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Option, Schema } from "effect"

const optString = Schema.OptionFromNullOr(Schema.String)
const optInt = Schema.OptionFromNullOr(Schema.Int)
const optFinite = Schema.OptionFromNullOr(Schema.Finite)

export const IssueIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("IssueId"))
export type IssueId = typeof IssueIdSchema.Type

export const ISSUE_CATEGORY_VALUES = ["error", "performance"] as const
export const IssueCategorySchema = Schema.Literals(ISSUE_CATEGORY_VALUES)
export type IssueCategory = typeof IssueCategorySchema.Type

export const PERFORMANCE_ISSUE_TYPE_VALUES = [
  "performance_slow_db_query",
  "performance_n_plus_one_db_queries",
  "performance_consecutive_db_queries",
  "performance_n_plus_one_api_calls",
  "performance_consecutive_http",
  "performance_large_http_payload",
  "performance_render_blocking_asset_span",
  "performance_uncompressed_assets",
] as const
export const PerformanceIssueTypeSchema = Schema.Literals(PERFORMANCE_ISSUE_TYPE_VALUES)
export type PerformanceIssueType = typeof PerformanceIssueTypeSchema.Type

export const ISSUE_TYPE_VALUES = ["error", ...PERFORMANCE_ISSUE_TYPE_VALUES] as const
export const IssueTypeSchema = Schema.Literals(ISSUE_TYPE_VALUES)
export type IssueType = typeof IssueTypeSchema.Type

export const IssueEvidenceDisplaySchema = Schema.Struct({
  name: Schema.String,
  value: Schema.String,
  important: Schema.Boolean,
})
export type IssueEvidenceDisplay = typeof IssueEvidenceDisplaySchema.Type

export const IssueEvidenceDataSchema = Schema.Struct({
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
})
export type IssueEvidenceData = typeof IssueEvidenceDataSchema.Type

export const IssueOccurrenceSchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  project_id: ProjectIdSchema,
  issue_id: IssueIdSchema,
  event_id: EventIdSchema,
  trace_id: TraceIdSchema,
  issue_type: PerformanceIssueTypeSchema,
  subtitle: Schema.String,
  evidence_data: IssueEvidenceDataSchema,
  evidence_display: Schema.Array(IssueEvidenceDisplaySchema),
  environment: optString,
  release: optString,
  timestamp: Schema.Finite,
  received_at: Schema.Finite,
})
export type IssueOccurrence = typeof IssueOccurrenceSchema.Type

export const ISSUE_STATUS_VALUES = ["unresolved", "resolved", "ignored"] as const
export const IssueStatusSchema = Schema.Literals(ISSUE_STATUS_VALUES)
export type IssueStatus = typeof IssueStatusSchema.Type

export const ISSUE_PRIORITY_VALUES = ["high", "medium", "low"] as const
export const IssuePrioritySchema = Schema.Literals(ISSUE_PRIORITY_VALUES)
export type IssuePriority = typeof IssuePrioritySchema.Type

export const ISSUE_SORT_VALUES = ["events", "lastSeen", "age", "trends", "users"] as const
export const IssueSortSchema = Schema.Literals(ISSUE_SORT_VALUES)
export type IssueSort = typeof IssueSortSchema.Type

export const ISSUE_TAG_SORT_VALUES = [
  "count",
  "-count",
  "last_seen",
  "-last_seen",
  "value",
  "-value",
] as const
export const IssueTagSortSchema = Schema.Literals(ISSUE_TAG_SORT_VALUES)
export type IssueTagSort = typeof IssueTagSortSchema.Type

export const ISSUE_TREND_VALUES = ["24h", "14d", "auto"] as const
export const IssueTrendRangeSchema = Schema.Literals(ISSUE_TREND_VALUES)
export type IssueTrendRange = typeof IssueTrendRangeSchema.Type

export const ISSUE_VIEW_VALUES = ["feed", "errors", "warnings"] as const
export const ISSUE_VIEW_STATUS_VALUES = [...ISSUE_STATUS_VALUES, "all"] as const
export const IssueViewSchema = Schema.Literals(ISSUE_VIEW_VALUES)
export type IssueView = typeof IssueViewSchema.Type
export const IssueViewStatusSchema = Schema.Literals(ISSUE_VIEW_STATUS_VALUES)
export type IssueViewStatus = typeof IssueViewStatusSchema.Type

const RELATIVE_RANGE_PATTERN = /^([1-9]\d{0,2})([hdw])$/u

export type RelativeRangeUnit = "h" | "d" | "w"

export const parseRelativeRange = (
  raw: string,
): { readonly count: number; readonly unit: RelativeRangeUnit } | undefined => {
  const match = RELATIVE_RANGE_PATTERN.exec(raw.trim().toLowerCase())
  if (match === null) return undefined
  const unit = match[2]
  if (unit !== "h" && unit !== "d" && unit !== "w") return undefined
  return { count: Number(match[1]), unit }
}

export const ISSUE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const
export const IssueRangeSchema = Schema.Union([
  Schema.Literals(ISSUE_RANGE_VALUES),
  Schema.String.check(Schema.isPattern(RELATIVE_RANGE_PATTERN)),
])
export type IssueRange = typeof IssueRangeSchema.Type

export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: EventTypeSchema,
  issue_category: IssueCategorySchema,
  issue_type: IssueTypeSchema,
  title: Schema.String,
  subtitle: optString,
  evidence_display: Schema.OptionFromNullOr(Schema.Array(IssueEvidenceDisplaySchema)),
  evidence_data: Schema.OptionFromNullOr(IssueEvidenceDataSchema),
  location: Schema.OptionFromNullOr(LocationSchema),
  level: Schema.OptionFromNullOr(LevelSchema),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  ignore_until: optFinite,
  ignore_count: optInt,
  ignore_window: optInt,
  ignore_user_count: optInt,
  ignore_user_window: optInt,
  assignee_id: optString,
  count: Schema.Int,
  user_count: optInt,
  period_count: optInt,
  period_user_count: optInt,
  trend: Schema.OptionFromNullOr(Schema.Array(Schema.Int)),
  trend_start: optFinite,
  trend_interval: optFinite,
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})
export type Issue = typeof IssueSchema.Type

export const IssueTagValueSchema = Schema.Struct({
  value: Schema.String,
  count: Schema.Int,
  last_seen: Schema.Finite,
})
export type IssueTagValue = typeof IssueTagValueSchema.Type

export const IssueTagSchema = Schema.Struct({
  key: Schema.String,
  total: Schema.Int,
  values: Schema.Array(IssueTagValueSchema),
})
export type IssueTag = typeof IssueTagSchema.Type

export const IssueTagsSchema = Schema.Struct({
  tags: Schema.Array(IssueTagSchema),
  total: Schema.Int,
})
export type IssueTags = typeof IssueTagsSchema.Type

const optInt32 = Schema.OptionFromNullOr(
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2_147_483_647 })),
)

export const MAX_SAVED_VIEW_NAME_LENGTH = 120

export const SavedIssueViewInputSchema = Schema.Struct({
  name: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_SAVED_VIEW_NAME_LENGTH),
    Schema.isTrimmed(),
  ),
  query: Schema.String,
  sort: Schema.OptionFromNullOr(IssueSortSchema),
  range: Schema.OptionFromNullOr(IssueRangeSchema),
  environment: optString,
  status: Schema.OptionFromNullOr(IssueViewStatusSchema),
  view: Schema.OptionFromNullOr(IssueViewSchema),
  trend: Schema.OptionFromNullOr(IssueTrendRangeSchema),
  start: optInt32,
  end: optInt32,
}).check(
  Schema.makeFilter(
    (input) =>
      Option.isNone(input.start) ||
      Option.isNone(input.end) ||
      input.start.value <= input.end.value,
  ),
)
export type SavedIssueViewInput = typeof SavedIssueViewInputSchema.Type

export const SavedIssueViewSchema = Schema.Struct({
  ...SavedIssueViewInputSchema.fields,
  id: Schema.String.check(Schema.isUUID()),
  project_id: ProjectIdSchema,
  owner_id: Schema.String,
})
export type SavedIssueView = typeof SavedIssueViewSchema.Type

export const IssueMergeResultSchema = Schema.Struct({
  parent: IssueIdSchema,
  children: Schema.Array(IssueIdSchema),
})
export type IssueMergeResult = typeof IssueMergeResultSchema.Type

export const MergedIssueSchema = Schema.Struct({
  id: IssueIdSchema,
  title: Schema.String,
  merged_at: Schema.Finite,
  actor_id: optString,
})
export type MergedIssue = typeof MergedIssueSchema.Type

export type MergeHash = {
  readonly strategy: string
  readonly hash: string
}

export const IssueIgnoreStateSchema = Schema.Struct({
  timesSeen: Schema.optionalKey(Schema.Int),
  usersSeen: Schema.optionalKey(Schema.Int),
})
export type IssueIgnoreState = typeof IssueIgnoreStateSchema.Type

export type MergeSnapshot = {
  readonly type: typeof EventTypeSchema.Type
  readonly title: string
  readonly location: Location | null
  readonly level: typeof LevelSchema.Type | null
  readonly status: IssueStatus
  readonly priority: IssuePriority
  readonly assigneeId: string | null
  readonly ignoreUntil?: number | null
  readonly ignoreCount?: number | null
  readonly ignoreWindow?: number | null
  readonly ignoreUserCount?: number | null
  readonly ignoreUserWindow?: number | null
  readonly ignoreState?: IssueIgnoreState | null
  readonly representativeEventId: string
  readonly count: number
  readonly firstSeen: number
  readonly lastSeen: number
}

export type MergeRelease = {
  readonly releaseId: string
  readonly environment: string
  readonly firstSeen: number
  readonly lastSeen: number
  readonly newToParent: boolean
}
