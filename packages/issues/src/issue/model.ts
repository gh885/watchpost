import {
  EventTypeSchema,
  LevelSchema,
  LocationSchema,
  type Location,
} from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

const optString = Schema.OptionFromNullOr(Schema.String)
const optInt = Schema.OptionFromNullOr(Schema.Int)
const optFinite = Schema.OptionFromNullOr(Schema.Finite)

export const IssueIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("IssueId"))
export type IssueId = typeof IssueIdSchema.Type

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

export const ISSUE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const
export const IssueRangeSchema = Schema.Union([
  Schema.Literals(ISSUE_RANGE_VALUES),
  Schema.String.check(Schema.isPattern(/^[1-9]\d{0,2}[hdw]$/)),
])
export type IssueRange = typeof IssueRangeSchema.Type

export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: EventTypeSchema,
  title: Schema.String,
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

export const SavedIssueViewInputSchema = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120), Schema.isTrimmed()),
  query: Schema.String,
  sort: Schema.OptionFromNullOr(IssueSortSchema),
  range: Schema.OptionFromNullOr(IssueRangeSchema),
  environment: optString,
  status: Schema.OptionFromNullOr(IssueViewStatusSchema),
  view: Schema.OptionFromNullOr(IssueViewSchema),
  trend: Schema.OptionFromNullOr(IssueTrendRangeSchema),
  start: optInt,
  end: optInt,
})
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

export const StatusActivitySchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  actorId: optString,
  previousStatus: IssueStatusSchema,
  status: IssueStatusSchema,
  timestamp: Schema.Finite,
})
export type StatusActivity = typeof StatusActivitySchema.Type
