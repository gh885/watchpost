import type { Event, RawEvent } from "@watchpost/events/interfaces"
import type { CorruptError, InvalidError, UnavailableError } from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type {
  SortDirection,
  TraceId,
  TraceSpan,
  TraceSummaryItem,
  TransactionEventItem,
  TransactionEventSort,
  TransactionSort,
  TransactionStats,
  TransactionSummaryItem,
} from "./model.ts"

export type TraceStoreError = CorruptError | InvalidError | UnavailableError

export type OffsetPage<A> = {
  readonly items: readonly A[]
  readonly nextOffset: Option.Option<number>
}

export type TraceWindowFilters = {
  readonly start: number
  readonly end: number
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly op: Option.Option<string>
}

export type ListTransactionsQuery = TraceWindowFilters & {
  readonly query: Option.Option<string>
  readonly sort: TransactionSort
  readonly direction: SortDirection
  readonly limit: number
  readonly offset: number
}

export type TransactionStatsQuery = TraceWindowFilters & {
  readonly transaction: Option.Option<string>
  readonly intervalSeconds: Option.Option<number>
  readonly now: number
}

export type ListTransactionEventsQuery = TraceWindowFilters & {
  readonly transaction: Option.Option<string>
  readonly status: Option.Option<string>
  readonly sort: TransactionEventSort
  readonly direction: SortDirection
  readonly limit: number
  readonly offset: number
}

export type ListTracesQuery = TraceWindowFilters & {
  readonly filterProjectIds: readonly ProjectId[]
  readonly scopeProjectIds: readonly ProjectId[]
  readonly query: Option.Option<string>
  readonly direction: SortDirection
  readonly breakdownSlices: number
  readonly limit: number
  readonly offset: number
}

/** @effect-expect-leaking Db */
export class TraceStore extends Context.Service<
  TraceStore,
  {
    readonly recordTransaction: (input: {
      readonly projectId: ProjectId
      readonly event: Event
      readonly raw: RawEvent
      readonly receivedAt: number
    }) => Effect.Effect<
      { readonly created: boolean; readonly traceId: TraceId },
      TraceStoreError,
      TxDb
    >
    readonly getTrace: (
      projectIds: readonly ProjectId[],
      traceId: TraceId,
    ) => Effect.Effect<Option.Option<readonly TraceSpan[]>, TraceStoreError, Db>
    readonly listTransactions: (
      projectId: ProjectId,
      query: ListTransactionsQuery,
    ) => Effect.Effect<OffsetPage<TransactionSummaryItem>, TraceStoreError, Db>
    readonly getTransactionStats: (
      projectId: ProjectId,
      query: TransactionStatsQuery,
    ) => Effect.Effect<TransactionStats, TraceStoreError, Db>
    readonly listTransactionEvents: (
      projectId: ProjectId,
      query: ListTransactionEventsQuery,
    ) => Effect.Effect<OffsetPage<TransactionEventItem>, TraceStoreError, Db>
    readonly listTraces: (
      query: ListTracesQuery,
    ) => Effect.Effect<OffsetPage<TraceSummaryItem>, TraceStoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, TraceStoreError, Db>
  }
>()("watchpost/traces/TraceStore") {}
