import { Schema } from "effect"

export const GROUPING_STRATEGY = "stacktrace:2026-12-03"

export const GROUPING_SOURCE_VALUES = ["default", "custom", "hybrid"] as const

export const GroupingSourceSchema = Schema.Literals(GROUPING_SOURCE_VALUES)

export type GroupingSource = typeof GroupingSourceSchema.Type
