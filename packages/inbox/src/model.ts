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

export const DATA_CATEGORY_VALUES = ["error", "transaction", "attachment", "default"] as const

export const DataCategorySchema = Schema.Literals(DATA_CATEGORY_VALUES)

export type DataCategory = typeof DataCategorySchema.Type
