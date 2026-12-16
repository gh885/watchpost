import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  atDecode,
  claimLeaseCandidate,
  completeLease,
  exhaustLease,
  failLease,
  leaseClaimSet,
  type Queryable,
} from "@watchpost/postgres"
import { and, eq, inArray, lt } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { type Delivery, type IngestError, IngestQueue } from "./service.ts"
import { encodeInboxInsert, inbox, inboxColumns } from "./tables.ts"

const encodeFailure = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))
const decodeInbox = Schema.decodeUnknownEffect(inboxColumns)

const claimNext = Effect.fn("IngestQueue.claimNext")(function* (
  db: Queryable,
  leaseSeconds: number,
): Effect.fn.Return<Option.Option<Delivery>, IngestError> {
  const candidate = yield* claimLeaseCandidate(db, inbox)
  if (Option.isNone(candidate)) return Option.none()
  const [claimed] = yield* db
    .update(inbox)
    .set(leaseClaimSet(inbox, leaseSeconds))
    .where(eq(inbox.id, candidate.value))
    .returning()
    .pipe(atDatabase)
  if (claimed === undefined) return yield* new UnavailableError({ reason: "领取没有返回租约" })
  const decoded = yield* decodeInbox(claimed).pipe(Effect.option)
  if (Option.isNone(decoded)) {
    const lastError = yield* encodeFailure(
      new CorruptError({ reason: "PayloadDecodeFailed" }),
    ).pipe(atDatabase)
    yield* db
      .update(inbox)
      .set({ state: "failed", leaseToken: null, leaseUntil: null, lastError })
      .where(eq(inbox.id, claimed.id))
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
        yield* connection
          .insert(inbox)
          .values(values)
          .onConflictDoNothing({ target: [inbox.projectId, inbox.eventId] })
          .pipe(atDatabase)
      }),
      claim: Effect.fn("IngestQueue.claim")(function* (leaseSeconds) {
        return yield* database.transaction(Effect.flatMap(Db, (db) => claimNext(db, leaseSeconds)))
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (delivery) {
        return yield* completeLease(yield* Db, inbox, delivery, "completed")
      }),
      fail: Effect.fn("IngestQueue.fail")(function* (delivery, options) {
        const lastError = yield* encodeFailure(options.failure).pipe(atDatabase)
        return yield* failLease(connection, inbox, delivery, {
          retryAfter: options.retryAfter,
          lastError,
        })
      }),
      exhaust: Effect.fn("IngestQueue.exhaust")(function* (delivery) {
        return yield* exhaustLease(connection, inbox, delivery)
      }),
      prune: Effect.fn("IngestQueue.prune")(function* (before) {
        const result = yield* (yield* Db)
          .delete(inbox)
          .where(and(inArray(inbox.state, ["completed", "failed"]), lt(inbox.availableAt, before)))
          .pipe(atDatabase)
        return result.rowCount ?? 0
      }),
    })
  }),
)
