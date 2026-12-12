import { Schema } from "effect"

export const AlertRuleIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AlertRuleId"),
)

export type AlertRuleId = typeof AlertRuleIdSchema.Type

const positive = Schema.Int.check(Schema.isGreaterThan(0))

export const ALERT_CONDITION_VALUES = ["new_issue", "regression", "event_frequency"] as const

export const AlertConditionSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("new_issue") }),
  Schema.Struct({ type: Schema.Literal("regression") }),
  Schema.Struct({
    type: Schema.Literal("event_frequency"),
    threshold: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    window_seconds: positive,
  }),
])

export type AlertCondition = typeof AlertConditionSchema.Type

const WebhookTargetSchema = Schema.Struct({
  type: Schema.Literal("webhook"),
  url: Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/u)),
})

export const AlertActionSchema = Schema.Union([WebhookTargetSchema])

export type AlertAction = typeof AlertActionSchema.Type
