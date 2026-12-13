import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { UsageBucket, UsageGroupBy } from "@watchpost/wire"

import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects/model"
import { Context, Schema, type Effect, type Option } from "effect"
export type OutcomeError = CorruptError | UnavailableError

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

export type OutcomeRecord = {
  readonly eventId: Option.Option<string>
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
  readonly quantity: number
}

export type UsageWindow = {
  readonly start: number
  readonly end: number
  readonly bucketSeconds: number
}

export type UsageSeriesQuery = {
  readonly projectIds: readonly ProjectId[]
  readonly start: number
  readonly end: number
  readonly intervalSeconds: number
  readonly groupBy: readonly UsageGroupBy[]
}

export type UsageGroup = {
  readonly outcome: Option.Option<Outcome>
  readonly reason: Option.Option<string>
  readonly projectId: Option.Option<ProjectId>
  readonly series: readonly number[]
  readonly totals: number
}

export type UsageSeries = {
  readonly start: number
  readonly end: number
  readonly intervalSeconds: number
  readonly intervals: readonly number[]
  readonly groups: readonly UsageGroup[]
}

/** @effect-expect-leaking Db */
export class OutcomeStore extends Context.Service<
  OutcomeStore,
  {
    readonly record: (
      projectId: ProjectId,
      receivedAt: number,
      outcomes: readonly OutcomeRecord[],
    ) => Effect.Effect<void, OutcomeError, Db>
    readonly acceptedCount: (
      projectId: ProjectId,
      start: number,
      end: number,
    ) => Effect.Effect<number, OutcomeError, Db>
    readonly usage: (
      projectId: ProjectId,
      window: UsageWindow,
    ) => Effect.Effect<readonly UsageBucket[], OutcomeError, Db>
    readonly series: (query: UsageSeriesQuery) => Effect.Effect<UsageSeries, OutcomeError, Db>
    readonly prune: (before: Date) => Effect.Effect<number, OutcomeError, Db>
  }
>()("watchpost/inbox/OutcomeStore") {}
