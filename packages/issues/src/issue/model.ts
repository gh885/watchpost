import {
  EventIdSchema,
  EventTypeSchema,
  LevelSchema,
  LocationSchema,
  PERFORMANCE_PROBLEM_TYPE_VALUES,
  PerformanceProblemEvidenceDataSchema,
  PerformanceProblemEvidenceDisplaySchema,
  PerformanceProblemTypeSchema,
  TimestampSchema,
  TraceIdSchema,
} from "@watchpost/events"
import { CursorPositionSchema, IssueIdSchema, ProjectIdSchema } from "@watchpost/wire"
import { Option, Schema } from "effect"

const optString = Schema.OptionFromNullOr(Schema.String)
const optInt = Schema.OptionFromNullOr(Schema.Int)
const optFinite = Schema.OptionFromNullOr(Schema.Finite)
const optTimestamp = Schema.OptionFromNullOr(TimestampSchema)

export const GroupHashIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("GroupHashId"),
)
export type GroupHashId = typeof GroupHashIdSchema.Type

export const IssueOccurrenceIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("IssueOccurrenceId"),
)
export type IssueOccurrenceId = typeof IssueOccurrenceIdSchema.Type

export const SavedIssueViewIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("SavedIssueViewId"),
)
export type SavedIssueViewId = typeof SavedIssueViewIdSchema.Type

export const ISSUE_CATEGORY_VALUES = ["error", "performance"] as const
export const IssueCategorySchema = Schema.Literals(ISSUE_CATEGORY_VALUES)
export type IssueCategory = typeof IssueCategorySchema.Type

export const ISSUE_TYPE_VALUES = ["error", ...PERFORMANCE_PROBLEM_TYPE_VALUES] as const
export const IssueTypeSchema = Schema.Literals(ISSUE_TYPE_VALUES)
export type IssueType = typeof IssueTypeSchema.Type

export const GROUP_RESOLUTION_VALUES = ["in_next_release", "in_release"] as const
const IssueResolutionSchema = Schema.Struct({
  type: Schema.Literals(GROUP_RESOLUTION_VALUES),
  anchorAt: TimestampSchema,
})
export type IssueResolution = typeof IssueResolutionSchema.Type

export const IssueOccurrenceSchema = Schema.Struct({
  id: IssueOccurrenceIdSchema,
  project_id: ProjectIdSchema,
  issue_id: IssueIdSchema,
  event_id: EventIdSchema,
  trace_id: TraceIdSchema,
  issue_type: PerformanceProblemTypeSchema,
  subtitle: Schema.String,
  evidence_data: PerformanceProblemEvidenceDataSchema,
  evidence_display: Schema.Array(PerformanceProblemEvidenceDisplaySchema),
  environment: optString,
  release: optString,
  timestamp: TimestampSchema,
  received_at: TimestampSchema,
}).annotate({
  identifier: "IssueOccurrence",
  title: "问题出现记录",
  description: "性能问题的单次发生记录",
})
export type IssueOccurrence = typeof IssueOccurrenceSchema.Type

export const ISSUE_STATUS_VALUES = ["unresolved", "resolved", "ignored"] as const
export const IssueStatusSchema = Schema.Literals(ISSUE_STATUS_VALUES)
export type IssueStatus = typeof IssueStatusSchema.Type

export const ISSUE_PRIORITY_VALUES = ["high", "medium", "low"] as const
export const IssuePrioritySchema = Schema.Literals(ISSUE_PRIORITY_VALUES)
export type IssuePriority = typeof IssuePrioritySchema.Type

const METRIC_SORT_VALUES = ["events", "trends", "users"] as const
const TIME_SORT_VALUES = ["lastSeen", "age"] as const
export const ISSUE_SORT_VALUES = [...METRIC_SORT_VALUES, ...TIME_SORT_VALUES] as const
export const IssueSortSchema = Schema.Literals(ISSUE_SORT_VALUES)
export type IssueSort = typeof IssueSortSchema.Type

const listPosition = {
  ...CursorPositionSchema.fields,
  start: TimestampSchema,
  end: TimestampSchema,
  filterByTime: Schema.Boolean,
}
export const IssueListCursorSchema = Schema.StringFromBase64Url.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Union([
        Schema.Struct({ ...listPosition, sort: Schema.Literals(TIME_SORT_VALUES) }),
        Schema.Struct({
          ...listPosition,
          sort: Schema.Literals(METRIC_SORT_VALUES),
          count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
        }),
      ]),
    ),
  ),
)
export type IssueListCursor = typeof IssueListCursorSchema.Type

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

const RELATIVE_RANGE_UNIT_SECONDS: Readonly<Record<RelativeRangeUnit, number>> = {
  h: 3600,
  d: 86_400,
  w: 604_800,
}

export const parseRelativeRange = (
  raw: string,
): { readonly count: number; readonly unit: RelativeRangeUnit } | undefined => {
  const match = RELATIVE_RANGE_PATTERN.exec(raw.trim().toLowerCase())
  if (match === null) return undefined
  const unit = match[2]
  if (unit !== "h" && unit !== "d" && unit !== "w") return undefined
  return { count: Number(match[1]), unit }
}

export const relativeRangeStartSeconds = (
  parsed: { readonly count: number; readonly unit: RelativeRangeUnit },
  nowSeconds: number,
): number => Math.max(0, nowSeconds - parsed.count * RELATIVE_RANGE_UNIT_SECONDS[parsed.unit])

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
  evidence_display: Schema.OptionFromNullOr(Schema.Array(PerformanceProblemEvidenceDisplaySchema)),
  evidence_data: Schema.OptionFromNullOr(PerformanceProblemEvidenceDataSchema),
  location: Schema.OptionFromNullOr(LocationSchema),
  level: Schema.OptionFromNullOr(LevelSchema),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  ignore_until: optTimestamp,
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
  trend_start: optTimestamp,
  trend_interval: optFinite,
  first_seen: TimestampSchema,
  last_seen: TimestampSchema,
}).annotate({ identifier: "Issue", title: "问题", description: "归组后的错误或性能问题" })
export type Issue = typeof IssueSchema.Type

export const IssueTagSuggestionSchema = Schema.Struct({
  value: Schema.String,
  count: Schema.Int,
}).annotate({
  identifier: "IssueTagSuggestion",
  title: "标签建议",
  description: "标签键或值候选项及匹配记录数",
})
export type IssueTagSuggestion = typeof IssueTagSuggestionSchema.Type

export const IssueTagValueSchema = Schema.Struct({
  value: Schema.String,
  count: Schema.Int,
  last_seen: TimestampSchema,
}).annotate({ identifier: "IssueTagValue", title: "标签值", description: "问题标签值及计数" })
export type IssueTagValue = typeof IssueTagValueSchema.Type

export const IssueTagSchema = Schema.Struct({
  key: Schema.String,
  total: Schema.Int,
  values: Schema.Array(IssueTagValueSchema),
}).annotate({ identifier: "IssueTag", title: "问题标签", description: "问题标签键及其值分布" })
export type IssueTag = typeof IssueTagSchema.Type

export const IssueTagsSchema = Schema.Struct({
  tags: Schema.Array(IssueTagSchema),
  total: Schema.Int,
}).annotate({ identifier: "IssueTags", title: "问题标签列表", description: "问题的标签集合与总数" })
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
})
  .check(
    Schema.makeFilter(
      (input) =>
        Option.isNone(input.start) ||
        Option.isNone(input.end) ||
        input.start.value <= input.end.value,
    ),
  )
  .annotate({
    identifier: "SavedIssueViewInput",
    title: "保存的问题视图输入",
    description: "创建或更新问题视图的载荷",
  })
export type SavedIssueViewInput = typeof SavedIssueViewInputSchema.Type

export const SavedIssueViewSchema = Schema.Struct({
  ...SavedIssueViewInputSchema.fields,
  id: SavedIssueViewIdSchema,
  project_id: ProjectIdSchema,
  owner_id: Schema.String,
}).annotate({
  identifier: "SavedIssueView",
  title: "保存的问题视图",
  description: "已保存的问题筛选视图",
})
export type SavedIssueView = typeof SavedIssueViewSchema.Type

export const IssueMergeResultSchema = Schema.Struct({
  parent: IssueIdSchema,
  children: Schema.Array(IssueIdSchema),
}).annotate({
  identifier: "IssueMergeResult",
  title: "问题合并结果",
  description: "合并后的父问题与子问题列表",
})
export type IssueMergeResult = typeof IssueMergeResultSchema.Type

export const MergedIssueSchema = Schema.Struct({
  id: IssueIdSchema,
  title: Schema.String,
  merged_at: TimestampSchema,
  actor_id: optString,
}).annotate({
  identifier: "MergedIssue",
  title: "已合并问题",
  description: "合并到当前问题的子问题摘要",
})
export type MergedIssue = typeof MergedIssueSchema.Type

export const IssueIgnoreStateSchema = Schema.Struct({
  timesSeen: Schema.optionalKey(Schema.Int),
  usersSeen: Schema.optionalKey(Schema.Int),
}).annotate({ identifier: "IssueIgnoreState", title: "忽略状态", description: "问题忽略计数状态" })
export type IssueIgnoreState = typeof IssueIgnoreStateSchema.Type

export const MergeSnapshotSchema = Schema.Struct({
  title: Schema.String,
  resolvedAt: Schema.NullOr(TimestampSchema),
  resolution: Schema.NullOr(
    Schema.Struct({
      ...IssueResolutionSchema.fields,
      actorId: Schema.NullOr(Schema.String),
    }),
  ),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  assigneeId: Schema.NullOr(Schema.String),
  ignoreUntil: Schema.NullOr(TimestampSchema),
  ignoreCount: Schema.NullOr(Schema.Int),
  ignoreWindow: Schema.NullOr(Schema.Int),
  ignoreUserCount: Schema.NullOr(Schema.Int),
  ignoreUserWindow: Schema.NullOr(Schema.Int),
  ignoreState: Schema.NullOr(IssueIgnoreStateSchema),
})
export type MergeSnapshot = typeof MergeSnapshotSchema.Type
