import type { EventIdSchema } from "@watchpost/events/interfaces"
import type { CorruptError, LeaseLostError, UnavailableError } from "@watchpost/model"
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

export type AlertError = CorruptError | LeaseLostError | UnavailableError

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

export type UpdateRuleInput = {
  readonly name: string
  readonly condition: AlertCondition
  readonly throttleSeconds: number
  readonly enabled: boolean
  readonly actions: readonly AlertAction[]
}

export type AlertHit = {
  readonly id: string
  readonly ruleId: AlertRuleId
  readonly ruleName: string
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
  readonly observed: number
  readonly firedAt: number
}

export type RuleStats = {
  readonly hits: number
  readonly lastFiredAt: Option.Option<number>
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
    readonly allRules: (projectId: ProjectId) => Effect.Effect<readonly AlertRule[], AlertError, Db>
    readonly createRule: (input: CreateRuleInput) => Effect.Effect<AlertRule, AlertError, Db>
    readonly updateRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
      input: UpdateRuleInput,
    ) => Effect.Effect<Option.Option<AlertRule>, AlertError, Db>
    readonly deleteRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
    ) => Effect.Effect<boolean, AlertError, Db>
    readonly stats: (
      projectId: ProjectId,
    ) => Effect.Effect<ReadonlyMap<AlertRuleId, RuleStats>, AlertError, Db>
    readonly recentHits: (
      projectId: ProjectId,
      limit: number,
    ) => Effect.Effect<readonly AlertHit[], AlertError, Db>
    readonly lastFiredAt: (
      ruleId: AlertRuleId,
      issueId: IssueId,
    ) => Effect.Effect<Option.Option<number>, AlertError, Db>
    readonly record: (input: HitInput) => Effect.Effect<void, AlertError, Db>
  }
>()("watchpost/alerts/AlertStore") {}
