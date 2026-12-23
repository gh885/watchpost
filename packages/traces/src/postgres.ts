import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  decodeRows,
  deleteInBatches,
  epochOf,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, asc, eq, lt } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"

import { TraceSpanSchema, type TraceId } from "./model.ts"
import { projectIdsCondition } from "./queries/shared.ts"
import { listTracesQuery } from "./queries/traces.ts"
import { getTransactionStatsQuery } from "./queries/transaction-stats.ts"
import { listTransactionEventsQuery, listTransactionsQuery } from "./queries/transactions.ts"
import { TraceStore } from "./service.ts"
import { encodeSpanInsert, spans } from "./tables.ts"
import { spansFromTransaction } from "./transaction.ts"

const decodeTraceSpans = decodeRows(TraceSpanSchema)

export const traceStoreLayer = Layer.succeed(
  TraceStore,
  TraceStore.of({
    recordTransaction: Effect.fn("TraceStore.recordTransaction")(function* (input) {
      const db = yield* TxDb
      const transaction = yield* spansFromTransaction(input.event, input.raw)
      const values = yield* Effect.forEach(
        transaction.spans,
        (row) =>
          encodeSpanInsert({
            projectId: input.projectId,
            traceId: transaction.traceId,
            spanId: row.span_id,
            parentSpanId: row.parent_span_id,
            transactionEventId: row.transaction_event_id,
            isTransaction: row.is_transaction,
            op: row.op,
            description: row.description,
            startTimestamp: row.start_timestamp,
            endTimestamp: row.end_timestamp,
            status: row.status,
            tags: row.tags,
            measurements: row.measurements,
            release: row.release,
            environment: row.environment,
            userKey: row.is_transaction ? transaction.rootUserKey : Option.none(),
            receivedAt: input.receivedAt,
          }),
        { concurrency: 1 },
      ).pipe(atDecode)
      const inserted = yield* db
        .insert(spans)
        .values(values)
        .onConflictDoNothing()
        .returning({ spanId: spans.spanId, isTransaction: spans.isTransaction })
        .pipe(atDatabase)
      return {
        created: inserted.some((row) => row.isTransaction),
        traceId: transaction.traceId,
      }
    }),
    getTrace: Effect.fn("TraceStore.getTrace")(function* (
      projectIds: readonly ProjectId[],
      traceId: TraceId,
    ) {
      if (projectIds.length === 0) return Option.none()
      const rows = yield* (yield* Db)
        .select({
          project_id: spans.projectId,
          span_id: spans.spanId,
          parent_span_id: spans.parentSpanId,
          transaction_event_id: spans.transactionEventId,
          is_transaction: spans.isTransaction,
          op: spans.op,
          description: spans.description,
          start_timestamp: epochOf(spans.startTimestamp),
          end_timestamp: epochOf(spans.endTimestamp),
          status: spans.status,
          tags: spans.tags,
          measurements: spans.measurements,
          release: spans.release,
          environment: spans.environment,
        })
        .from(spans)
        .where(and(projectIdsCondition(projectIds), eq(spans.traceId, traceId)))
        .orderBy(asc(spans.startTimestamp), asc(spans.spanId), asc(spans.projectId))
        .pipe(atDatabase)
      if (rows.length === 0) return Option.none()
      return Option.some(yield* decodeTraceSpans(rows))
    }),
    listTransactions: listTransactionsQuery,
    getTransactionStats: getTransactionStatsQuery,
    listTransactionEvents: listTransactionEventsQuery,
    listTraces: listTracesQuery,
    prune: Effect.fn("TraceStore.prune")(function* (before, batchSize) {
      return yield* deleteInBatches(yield* Db, spans, lt(spans.receivedAt, before), batchSize)
    }),
  }),
)
