import { DuplicateEvent } from "@watchpost/events"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  deleteInBatches,
  type Queryable,
} from "@watchpost/postgres"
import { and, eq, lt, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import { Effect, Option } from "effect"

import { encodeSpanInsert, spans } from "./schema.ts"
import type { RecordTransactionInput } from "./trace-store.ts"
import { spansFromTransaction } from "./transaction.ts"

export const transactionRoot = (
  db: Queryable,
  projectId: string | AnyPgColumn,
  eventId: string | AnyPgColumn,
) =>
  db
    .select({ receivedAt: spans.receivedAt, traceId: spans.traceId, spanId: spans.spanId })
    .from(spans)
    .where(
      and(
        sql`${spans.isTransaction}`,
        eq(spans.projectId, projectId),
        eq(spans.transactionEventId, eventId),
      ),
    )

export const recordTransaction = Effect.fn("TraceStore.recordTransaction")(function* (
  input: RecordTransactionInput,
) {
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
    .returning({ isTransaction: spans.isTransaction })
    .pipe(atDatabase)
  if (!inserted.some((row) => row.isTransaction)) {
    return yield* new DuplicateEvent({ eventId: input.event.event_id })
  }
  return transaction.traceId
})

export const pruneSpans = Effect.fn("TraceStore.prune")(function* (
  before: Date,
  batchSize: number,
) {
  const db = yield* Db
  return yield* deleteInBatches(db, spans, lt(spans.receivedAt, before), batchSize)
})
