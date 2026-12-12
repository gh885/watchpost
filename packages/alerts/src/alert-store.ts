import type { EventIdSchema } from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import type { IssueId } from "@watchpost/issues/model"
import { Context, Schema, type Effect, type Option } from "effect"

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

export const AlertRuleSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  project_id: ProjectIdSchema,
  name: Schema.String,
  condition: AlertConditionSchema,
  throttle_seconds: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  enabled: Schema.Boolean,
  created_at: Schema.Finite,
})

export type AlertRule = typeof AlertRuleSchema.Type

export type CreateRuleInput = {
  readonly projectId: ProjectId
  readonly name: string
  readonly condition: AlertCondition
  readonly throttleSeconds: number
  readonly enabled: boolean
}

export type Occurrence = {
  readonly type: "issue_created" | "event_counted" | "issue_regressed"
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
}

export type HitInput = {
  readonly ruleId: AlertRuleId
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
  readonly condition: AlertCondition
  readonly observed: number
  readonly firedAt: number
}

export class AlertError extends Schema.TaggedError<AlertError, { readonly brand: unique symbol }>()(
  "AlertError",
  {
    ...FAILURE_FIELDS,
    code: failureCodeSchema(["Unavailable", "Corrupt"]),
    cause: Schema.Defect(),
  },
) {}

/** @effect-expect-leaking Db */
export class AlertStore extends Context.Service<
  AlertStore,
  {
    readonly rules: (projectId: ProjectId) => Effect.Effect<readonly AlertRule[], AlertError, Db>
    readonly createRule: (input: CreateRuleInput) => Effect.Effect<AlertRule, AlertError, Db>
    readonly lastFiredAt: (
      ruleId: AlertRuleId,
      issueId: IssueId,
    ) => Effect.Effect<Option.Option<number>, AlertError, Db>
    readonly record: (input: HitInput) => Effect.Effect<void, AlertError, Db>
  }
>()("watchpost/alerts/AlertStore") {}
