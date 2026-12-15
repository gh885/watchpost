import type { EventIdSchema } from "@watchpost/events/interfaces"
import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { AlertAction, AlertCondition, AlertRule, AlertRuleId } from "./model.ts"

export type AlertError = CorruptError | UnavailableError

export type AlertStoreError = CorruptError | UnavailableError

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
    readonly rules: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly AlertRule[], AlertStoreError, Db>
    readonly allRules: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly AlertRule[], AlertStoreError, Db>
    readonly createRule: (input: CreateRuleInput) => Effect.Effect<AlertRule, AlertStoreError, Db>
    readonly updateRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
      input: UpdateRuleInput,
    ) => Effect.Effect<Option.Option<AlertRule>, AlertStoreError, Db>
    readonly deleteRule: (
      projectId: ProjectId,
      ruleId: AlertRuleId,
    ) => Effect.Effect<boolean, AlertStoreError, Db>
    readonly stats: (
      projectId: ProjectId,
    ) => Effect.Effect<ReadonlyMap<AlertRuleId, RuleStats>, AlertStoreError, Db>
    readonly recentHits: (
      projectId: ProjectId,
      limit: number,
    ) => Effect.Effect<readonly AlertHit[], AlertStoreError, Db>
    readonly lastFiredAt: (
      ruleId: AlertRuleId,
      issueId: IssueId,
    ) => Effect.Effect<Option.Option<number>, AlertStoreError, Db>
    readonly record: (input: HitInput) => Effect.Effect<void, AlertStoreError, Db>
  }
>()("watchpost/alerts/AlertStore") {}
