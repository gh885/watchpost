import {
  EventIdSchema,
  MAX_EMAIL_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  TimestampSchema,
} from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Duration, type Option, Schema } from "effect"

export const AlertRuleIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AlertRuleId"),
)
export type AlertRuleId = typeof AlertRuleIdSchema.Type

export const DELIVERY_STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const
export const DeliveryStateSchema = Schema.Literals(DELIVERY_STATE_VALUES)
export type DeliveryState = typeof DeliveryStateSchema.Type

export const MAX_ALERT_RULE_NAME_LENGTH = 64
export const MAX_ALERT_THROTTLE_SECONDS = Duration.toSeconds(Duration.days(7))
export const MAX_ALERT_ACTIONS = 10

export const AlertRuleNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_ALERT_RULE_NAME_LENGTH),
)
export const AlertEnvironmentSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_ENVIRONMENT_LENGTH),
  Schema.isPattern(/^\S(?:[^\r\n]*\S)?$/u),
)
export const isAlertEnvironment = Schema.is(AlertEnvironmentSchema)
export const AlertEmailSchema = Schema.String.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(MAX_EMAIL_LENGTH),
  Schema.isPattern(/^[^\s@<>(),;:\\"[\]]+@[^\s@<>(),;:\\"[\]]+\.[^\s@<>(),;:\\"[\]]+$/u),
)
export const isAlertEmail = Schema.is(AlertEmailSchema)
export const AlertThresholdSchema = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
export const AlertWindowSecondsSchema = Schema.Int.check(Schema.isGreaterThan(0))
export const AlertThrottleSecondsSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(MAX_ALERT_THROTTLE_SECONDS),
)
export const AlertWebhookUrlSchema = Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/u))
export const isAlertWebhookUrl = Schema.is(AlertWebhookUrlSchema)

export const ALERT_CONDITION_VALUES = ["new_issue", "regression", "event_frequency"] as const

export const AlertConditionSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("new_issue") }),
  Schema.Struct({ type: Schema.Literal("regression") }),
  Schema.Struct({
    type: Schema.Literal("event_frequency"),
    threshold: AlertThresholdSchema,
    window_seconds: AlertWindowSecondsSchema,
  }),
])
export type AlertCondition = typeof AlertConditionSchema.Type

export const AlertActionSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("webhook"),
    url: AlertWebhookUrlSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("email"),
    to: AlertEmailSchema,
  }),
])
export type AlertAction = typeof AlertActionSchema.Type

export const AlertRuleSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  project_id: ProjectIdSchema,
  name: AlertRuleNameSchema,
  environment: Schema.OptionFromNullOr(AlertEnvironmentSchema),
  condition: AlertConditionSchema,
  throttle_seconds: AlertThrottleSecondsSchema,
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema),
  created_at: Schema.Finite,
})
export type AlertRule = typeof AlertRuleSchema.Type

export type Occurrence = {
  readonly type: "issue_created" | "event_counted" | "issue_regressed"
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
  readonly environment: Option.Option<string>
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
