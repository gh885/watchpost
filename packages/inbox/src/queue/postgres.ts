import {
  CorruptError,
  type Failure,
  FailureSchema,
  toFailureRecord,
  UnavailableError,
} from "@watchpost/failure"
import {
  Database,
  Db,
  TxDb,
  atDatabase,
  atDecode,
  claimLease,
  completeLease,
  deleteInBatches,
  exhaustLease,
  failLease,
  type Queryable,
} from "@watchpost/postgres"
import { eq, inArray, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { type Delivery, type IngestError, IngestQueue } from "./service.ts"
import { encodeInboxInsert, inbox, inboxColumns } from "./tables.ts"

const encodeFailureRecord = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))
const encodeFailure = (failure: Failure) => encodeFailureRecord(toFailureRecord(failure))
const decodeInbox = Schema.decodeUnknownEffect(inboxColumns)

const claimNext = Effect.fn("IngestQueue.claimNext")(function* (
  db: Queryable,
  leaseSeconds: number,
): Effect.fn.Return<Option.Option<Delivery>, IngestError> {
  const claimed = yield* claimLease(db, inbox, leaseSeconds, (id, values) =>
    db.update(inbox).set(values).where(eq(inbox.id, id)).returning().pipe(atDatabase),
  )
  if (Option.isNone(claimed)) return Option.none()
  const decoded = yield* decodeInbox(claimed.value).pipe(Effect.option)
  if (Option.isNone(decoded)) {
    const lastError = yield* encodeFailure(
      new CorruptError({ reason: "PayloadDecodeFailed" }),
    ).pipe(atDatabase)
    yield* db
      .update(inbox)
      .set({ state: "failed", leaseToken: null, leaseUntil: null, lastError })
      .where(eq(inbox.id, claimed.value.id))
      .pipe(atDatabase)
    return yield* claimNext(db, leaseSeconds)
  }
  const row = decoded.value
  const token = yield* Effect.fromOption(
    row.leaseToken,
    () => new UnavailableError({ reason: "领取没有返回租约" }),
  )
  return Option.some({ id: row.id, token, attempts: row.attempts, payload: row.payload })
})

export const ingestQueueLayer = Layer.effect(
  IngestQueue,
  Effect.gen(function* () {
    const connection = yield* Db
    const database = yield* Database
    return IngestQueue.of({
      insert: Effect.fn("IngestQueue.insert")(function* (payload) {
        const values = yield* encodeInboxInsert({
          projectId: payload.event.project_id,
          eventId: payload.event.event.event_id,
          payload,
          receivedAt: payload.receivedAt,
        }).pipe(atDecode)
        const result = yield* connection
          .insert(inbox)
          .values(values)
          .onConflictDoNothing({ target: [inbox.projectId, inbox.eventId] })
          .pipe(atDatabase)
        return (result.rowCount ?? 0) > 0
      }),
      claim: Effect.fn("IngestQueue.claim")(function* (leaseSeconds) {
        return yield* database.transaction(Effect.flatMap(Db, (db) => claimNext(db, leaseSeconds)))
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (delivery) {
        return yield* completeLease(yield* TxDb, inbox, delivery, "completed")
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
        return yield* deleteInBatches(
          yield* Db,
          inbox,
          sql`${inArray(inbox.state, ["completed", "failed"])} and ${lt(inbox.availableAt, before)}`,
          batchSize,
        )
      }),
    })
  }),
)
