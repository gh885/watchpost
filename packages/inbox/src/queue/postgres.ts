import {
  CorruptError,
  type Failure,
  FailureSchema,
  toFailureRecord,
  UnavailableError,
} from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  claimLeaseBatch,
  deleteInBatches,
  deleteLease,
  exhaustLease,
  failLease,
  type Queryable,
} from "@watchpost/postgres"
import { eq, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { EventPayloadSchema } from "./model.ts"
import { type Delivery, type IngestError, IngestQueue } from "./service.ts"
import { encodeInboxInsert, inbox, inboxColumns, ingestDedup } from "./tables.ts"

const encodeFailureRecord = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))
const encodeFailure = (failure: Failure) => encodeFailureRecord(toFailureRecord(failure))
const encodePayloadJson = Schema.encodeEffect(Schema.fromJsonString(EventPayloadSchema))
const decodeInbox = Schema.decodeUnknownEffect(inboxColumns)

const claimValidBatch = Effect.fn("IngestQueue.claimValidBatch")(function* (
  db: Queryable,
  leaseSeconds: number,
  limit: number,
): Effect.fn.Return<readonly Delivery[], IngestError> {
  if (limit <= 0) return []
  for (;;) {
    const claimed = yield* claimLeaseBatch(db, inbox, leaseSeconds, limit)
    if (claimed.length === 0) return []
    const valid: Delivery[] = []
    for (const raw of claimed) {
      const decoded = yield* decodeInbox(raw).pipe(Effect.option)
      if (Option.isNone(decoded)) {
        const id = typeof raw.id === "string" ? raw.id : undefined
        if (id !== undefined) {
          const lastError = yield* encodeFailure(
            new CorruptError({ reason: "PayloadDecodeFailed" }),
          ).pipe(atDatabase)
          yield* db
            .update(inbox)
            .set({ state: "failed", leaseToken: null, leaseUntil: null, lastError })
            .where(eq(inbox.id, id))
            .pipe(atDatabase)
        }
        continue
      }
      const row = decoded.value
      const token = yield* Effect.fromOption(
        row.leaseToken,
        () => new UnavailableError({ reason: "领取没有返回租约" }),
      )
      valid.push({ id: row.id, token, attempts: row.attempts, payload: row.payload })
    }
    if (valid.length > 0 || claimed.length < limit) return valid
  }
})

export const ingestQueueLayer = Layer.effect(
  IngestQueue,
  Effect.gen(function* () {
    const connection = yield* Db
    return IngestQueue.of({
      insert: Effect.fn("IngestQueue.insert")(function* (payload) {
        const values = yield* encodeInboxInsert({
          projectId: payload.event.project_id,
          eventId: payload.event.event.event_id,
          payload,
          receivedAt: payload.receivedAt,
        }).pipe(atDecode)
        const encodedPayload = yield* encodePayloadJson(payload).pipe(atDecode)
        const result = yield* connection
          .execute(
            sql`with dedup as (
              insert into ${ingestDedup} (project_id, event_id, received_at)
              values (${values.projectId}, ${values.eventId}, ${values.receivedAt})
              on conflict (project_id, event_id) do nothing
              returning 1
            )
            insert into ${inbox} (project_id, event_id, payload, received_at)
            select ${values.projectId}, ${values.eventId}, ${encodedPayload}::jsonb, ${values.receivedAt}
            from dedup
            on conflict (project_id, event_id) do nothing`,
          )
          .pipe(atDatabase)
        return (result.rowCount ?? 0) > 0
      }),
      claim: Effect.fn("IngestQueue.claim")(function* (leaseSeconds: number, limit?: number) {
        return yield* claimValidBatch(connection, leaseSeconds, limit ?? 1)
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (delivery) {
        return yield* deleteLease(yield* TxDb, inbox, delivery)
      }),
      fail: Effect.fn("IngestQueue.fail")(function* (delivery, options) {
        const lastError = yield* encodeFailure(options.failure).pipe(atDatabase)
        return yield* failLease(yield* Db, inbox, delivery, {
          retryAfter: options.retryAfter,
          lastError,
        })
      }),
      exhaust: Effect.fn("IngestQueue.exhaust")(function* (delivery) {
        return yield* exhaustLease(yield* Db, inbox, delivery)
      }),
      prune: Effect.fn("IngestQueue.prune")(function* (before, batchSize = 1000) {
        const db = yield* Db
        const failed = yield* deleteInBatches(
          db,
          inbox,
          sql`${eq(inbox.state, "failed")} and ${lt(inbox.availableAt, before)}`,
          batchSize,
        )
        const dedup = yield* deleteInBatches(
          db,
          ingestDedup,
          lt(ingestDedup.receivedAt, before),
          batchSize,
        )
        return { inbox: failed, dedup }
      }),
    })
  }),
)
