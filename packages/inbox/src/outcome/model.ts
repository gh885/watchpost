import { TimestampSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const OUTCOME_BUCKET_SECONDS = 60

export const outcomeBucketOf = (epochSeconds: number): number =>
  Math.floor(epochSeconds / OUTCOME_BUCKET_SECONDS) * OUTCOME_BUCKET_SECONDS

export const OUTCOME_VALUES = [
  "accepted",
  "filtered",
  "rate_limited",
  "invalid",
  "abuse",
  "client_discard",
] as const

export const OutcomeSchema = Schema.Literals(OUTCOME_VALUES)

export type Outcome = typeof OutcomeSchema.Type

export const USAGE_OUTCOME_VALUES = [
  "accepted",
  "rate_limited",
  "invalid",
  "client_discard",
] as const

export const UsageOutcomeSchema = Schema.Literals(USAGE_OUTCOME_VALUES)

export type UsageOutcome = typeof UsageOutcomeSchema.Type

export const UsageBucketSchema = Schema.Struct({
  start: TimestampSchema,
  accepted: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  rate_limited: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  invalid: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  client_discard: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}).annotate({ identifier: "UsageBucket", title: "用量分桶", description: "时间桶内的接入结果计数" })

export type UsageBucket = typeof UsageBucketSchema.Type

export const USAGE_GROUP_BY_VALUES = ["outcome", "reason", "project", "category"] as const

export const UsageGroupBySchema = Schema.Literals(USAGE_GROUP_BY_VALUES)

export type UsageGroupBy = typeof UsageGroupBySchema.Type

export const DATA_CATEGORY_VALUES = [
  "error",
  "transaction",
  "attachment",
  "feedback",
  "monitor",
  "default",
] as const

export const DataCategorySchema = Schema.Literals(DATA_CATEGORY_VALUES)

export type DataCategory = typeof DataCategorySchema.Type

export const categoryOfEventType = (type: string): DataCategory =>
  type === "transaction" ? "transaction" : "error"

export const normalizeDataCategory = (category: DataCategory): DataCategory =>
  category === "default" ? "error" : category

export const expandDataCategories = (
  categories: readonly DataCategory[],
): readonly DataCategory[] => {
  const resolved = new Set<DataCategory>()
  for (const category of categories) {
    if (category === "error") {
      resolved.add("error")
      resolved.add("default")
    } else {
      resolved.add(category)
    }
  }
  return [...resolved]
}

export const UsageGroupSchema = Schema.Struct({
  category: Schema.OptionFromNullOr(DataCategorySchema),
  outcome: Schema.OptionFromNullOr(OutcomeSchema),
  reason: Schema.OptionFromNullOr(Schema.String),
  projectId: Schema.OptionFromNullOr(ProjectIdSchema),
  series: Schema.Array(Schema.Int),
  totals: Schema.Int,
}).annotate({ identifier: "UsageGroup", title: "用量分组", description: "按维度分组的用量序列" })
export type UsageGroup = typeof UsageGroupSchema.Type

export const UsageSeriesSchema = Schema.Struct({
  start: TimestampSchema,
  end: TimestampSchema,
  intervalSeconds: Schema.Int,
  intervals: Schema.Array(Schema.Finite),
  groups: Schema.Array(UsageGroupSchema),
}).annotate({
  identifier: "UsageSeries",
  title: "用量序列",
  description: "时间范围内的用量分组序列",
})
export type UsageSeries = typeof UsageSeriesSchema.Type
