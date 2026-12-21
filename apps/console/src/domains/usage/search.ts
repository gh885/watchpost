import { Schema } from "effect"

import { BooleanParamSchema, createSearchParser } from "#/shared/router/search.ts"

import { USAGE_CATEGORIES, USAGE_RANGES } from "./queries.ts"

const UsageTransformSchema = Schema.Literals(["periodic", "cumulative"])
const UsageCategorySchema = Schema.Literals(USAGE_CATEGORIES)

const StatsSearchSchema = Schema.Struct({
  range: Schema.optionalKey(Schema.Literals(USAGE_RANGES)),
  transform: Schema.optionalKey(UsageTransformSchema),
  clientDiscard: Schema.optionalKey(BooleanParamSchema),
  category: Schema.optionalKey(UsageCategorySchema),
})

export type StatsSearch = typeof StatsSearchSchema.Type
export type UsageTransform = typeof UsageTransformSchema.Type
export const parseStatsSearch = createSearchParser(StatsSearchSchema)
