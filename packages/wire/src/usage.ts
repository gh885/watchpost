import { Schema } from "effect"

export const USAGE_OUTCOME_VALUES = [
  "accepted",
  "rate_limited",
  "invalid",
  "client_discard",
] as const

export const UsageOutcomeSchema = Schema.Literals(USAGE_OUTCOME_VALUES)

export type UsageOutcome = typeof UsageOutcomeSchema.Type

export const UsageBucketSchema = Schema.Struct({
  start: Schema.Finite,
  accepted: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  rate_limited: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  invalid: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  client_discard: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})

export type UsageBucket = typeof UsageBucketSchema.Type

export const USAGE_GROUP_BY_VALUES = ["outcome", "reason", "project", "category"] as const

export const UsageGroupBySchema = Schema.Literals(USAGE_GROUP_BY_VALUES)

export type UsageGroupBy = typeof UsageGroupBySchema.Type
