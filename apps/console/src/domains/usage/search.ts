import { Schema } from "effect"

import {
  BooleanParamSchema,
  createSearchParser,
  searchParamWithDefault,
  type SearchPatch,
} from "#/shared/router/search.ts"

import { USAGE_CATEGORIES, USAGE_RANGES } from "./queries.ts"

const UsageTransformSchema = Schema.Literals(["periodic", "cumulative"])
const UsageCategorySchema = Schema.Literals(USAGE_CATEGORIES)

export type UsageTransform = typeof UsageTransformSchema.Type

export const STATS_SEARCH_DEFAULTS = {
  range: "24h",
  transform: "periodic",
  clientDiscard: false,
  category: "error",
} as const

const StatsSearchSchema = Schema.Struct({
  range: searchParamWithDefault(Schema.Literals(USAGE_RANGES), STATS_SEARCH_DEFAULTS.range),
  transform: searchParamWithDefault(UsageTransformSchema, STATS_SEARCH_DEFAULTS.transform),
  clientDiscard: searchParamWithDefault(BooleanParamSchema, STATS_SEARCH_DEFAULTS.clientDiscard),
  category: searchParamWithDefault(UsageCategorySchema, STATS_SEARCH_DEFAULTS.category),
})

export type StatsSearch = ReturnType<typeof parseStatsSearch>
export type StatsSearchPatch = SearchPatch<StatsSearch>

export const parseStatsSearch = createSearchParser(StatsSearchSchema)
