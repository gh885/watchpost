import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type {
  DataCategory,
  Outcome,
  UsageBucket,
  UsageGroup,
  UsageGroupBy,
  UsageSeries,
} from "./model.ts"

export type { UsageGroup, UsageSeries }

export type OutcomeError = CorruptError | UnavailableError

export type OutcomeRecord = {
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
  readonly quantity: number
}

export type OutcomeBucketDelta = {
  readonly projectId: ProjectId
  readonly bucket: number
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
  readonly quantity: number
}

export const singleOutcome = (input: {
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
}): OutcomeRecord => ({
  ...input,
  quantity: 1,
})

export type UsageWindow = {
  readonly start: number
  readonly end: number
  readonly bucketSeconds: number
  readonly category: Option.Option<DataCategory>
}

export type UsageSeriesQuery = {
  readonly projectIds: readonly ProjectId[]
  readonly start: number
  readonly end: number
  readonly intervalSeconds: number
  readonly groupBy: readonly UsageGroupBy[]
  readonly categories: readonly DataCategory[]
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
    readonly recordDeltas: (
      deltas: readonly OutcomeBucketDelta[],
    ) => Effect.Effect<void, OutcomeError, Db>
    readonly acceptedCount: (
      projectId: ProjectId,
      start: number,
      end: number,
      category: Option.Option<DataCategory>,
    ) => Effect.Effect<number, OutcomeError, Db>
    readonly usage: (
      projectId: ProjectId,
      window: UsageWindow,
    ) => Effect.Effect<readonly UsageBucket[], OutcomeError, Db>
    readonly series: (query: UsageSeriesQuery) => Effect.Effect<UsageSeries, OutcomeError, Db>
    readonly prune: (before: Date, batchSize?: number) => Effect.Effect<number, OutcomeError, Db>
  }
>()("watchpost/inbox/OutcomeStore") {}
