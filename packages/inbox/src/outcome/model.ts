import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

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
})
export type UsageGroup = typeof UsageGroupSchema.Type

export const UsageSeriesSchema = Schema.Struct({
  start: Schema.Finite,
  end: Schema.Finite,
  intervalSeconds: Schema.Int,
  intervals: Schema.Array(Schema.Finite),
  groups: Schema.Array(UsageGroupSchema),
})
export type UsageSeries = typeof UsageSeriesSchema.Type
