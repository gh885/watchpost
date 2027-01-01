import { EnvironmentNameSchema, EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueAction } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Duration, Schema } from "effect"

import { AlertActionSchema } from "../channel/model.ts"

export const AlertRuleIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AlertRuleId"),
)
export type AlertRuleId = typeof AlertRuleIdSchema.Type

export const MAX_ALERT_RULE_NAME_LENGTH = 64
export const DEFAULT_ALERT_WINDOW_SECONDS = Duration.toSeconds(Duration.hours(1))
export const DEFAULT_ALERT_THROTTLE_SECONDS = 300
export const MAX_ALERT_THROTTLE_SECONDS = Duration.toSeconds(Duration.days(7))
export const MAX_ALERT_ACTIONS = 10

export const AlertRuleNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_ALERT_RULE_NAME_LENGTH),
)
export const AlertThresholdSchema = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
export const AlertWindowSecondsSchema = Schema.Int.check(Schema.isGreaterThan(0))
export const AlertThrottleSecondsSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(MAX_ALERT_THROTTLE_SECONDS),
)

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
  .annotate({ identifier: "AlertCondition", title: "告警条件", description: "触发告警的规则条件" })
  .pipe(Schema.toTaggedUnion("type"))
export type AlertCondition = typeof AlertConditionSchema.Type

export const AlertRuleSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  projectId: ProjectIdSchema,
  name: AlertRuleNameSchema,
  environment: Schema.OptionFromNullOr(EnvironmentNameSchema),
  condition: AlertConditionSchema,
  throttleSeconds: AlertThrottleSecondsSchema,
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema),
  createdAt: TimestampSchema,
}).annotate({ identifier: "AlertRule", title: "告警规则", description: "项目的告警规则定义" })
export type AlertRule = typeof AlertRuleSchema.Type

export type Occurrence = Pick<
  Extract<IssueAction, { readonly type: "issue_created" | "event_counted" | "issue_regressed" }>,
  "type" | "issueId" | "eventId" | "environment"
>

export const AlertHitIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AlertHitId"),
)
export type AlertHitId = typeof AlertHitIdSchema.Type

export const AlertHitSchema = Schema.Struct({
  id: AlertHitIdSchema,
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  observed: Schema.Int,
  firedAt: TimestampSchema,
}).annotate({
  identifier: "AlertHit",
  title: "告警触发记录",
  description: "规则命中并触发的一次告警",
})
export type AlertHit = typeof AlertHitSchema.Type

export const ruleIssueKey = (ruleId: string, issueId: string): string => `${ruleId}\u0000${issueId}`
