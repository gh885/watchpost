import { EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const AlertRuleIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AlertRuleId"),
)
export type AlertRuleId = typeof AlertRuleIdSchema.Type

const positive = Schema.Int.check(Schema.isGreaterThan(0))

export const DELIVERY_STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const
export const DeliveryStateSchema = Schema.Literals(DELIVERY_STATE_VALUES)
export type DeliveryState = typeof DeliveryStateSchema.Type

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

export const AlertActionSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("webhook"),
    url: Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/u)),
  }),
])
export type AlertAction = typeof AlertActionSchema.Type

export const AlertRuleSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  project_id: ProjectIdSchema,
  name: Schema.String,
  condition: AlertConditionSchema,
  throttle_seconds: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema),
  created_at: Schema.Finite,
})
export type AlertRule = typeof AlertRuleSchema.Type

export type Occurrence = {
  readonly type: "issue_created" | "event_counted" | "issue_regressed"
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
}

export const AlertHitSchema = Schema.Struct({
  id: Schema.String,
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  observed: Schema.Int,
  firedAt: TimestampSchema,
})
export type AlertHit = typeof AlertHitSchema.Type
