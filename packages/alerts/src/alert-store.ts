import type { EventIdSchema } from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import type { IssueId } from "@watchpost/issues/model"
import { Context, Schema, type Effect, type Option } from "effect"
import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertRuleIdSchema,
  type AlertAction,
  type AlertCondition,
  type AlertRuleId,
} from "./model.ts"

export class AlertError extends Schema.TaggedError<AlertError, { readonly brand: unique symbol }>()(
  "AlertError",
  {
    ...FAILURE_FIELDS,
    code: failureCodeSchema(["Unavailable", "Corrupt", "LeaseLost"]),
    cause: Schema.Defect(),
  },
) {}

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

export type CreateRuleInput = {
  readonly projectId: ProjectId
  readonly name: string
  readonly condition: AlertCondition
  readonly throttleSeconds: number
  readonly enabled: boolean
  readonly actions: readonly AlertAction[]
}

export type Occurrence = {
  readonly type: "issue_created" | "event_counted" | "issue_regressed"
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
}

export type HitInput = {
  readonly ruleId: AlertRuleId
  readonly ruleName: string
  readonly actions: readonly AlertAction[]
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
  readonly condition: AlertCondition
  readonly observed: number
  readonly firedAt: number
}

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
