import { CorruptError, FailureSchema, UnavailableError } from "@watchpost/failure"
import { Database, Db, atDatabase, atDecode, type Queryable } from "@watchpost/postgres"
import { and, asc, eq, inArray, lt, lte, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { type Delivery, type IngestError, IngestQueue } from "./service.ts"
import { encodeInboxInsert, inbox, inboxColumns } from "./tables.ts"

const ownership = (delivery: Delivery) =>
  and(
    eq(inbox.id, delivery.id),
    eq(inbox.leaseToken, delivery.token),
    eq(inbox.state, "processing"),
  )

const encodeFailure = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))

const claimNext = Effect.fn("IngestQueue.claimNext")(function* (
  db: Queryable,
  leaseSeconds: number,
): Effect.fn.Return<Option.Option<Delivery>, IngestError> {
  const candidates = yield* db
    .select({ id: inbox.id })
    .from(inbox)
    .where(
      or(
        and(eq(inbox.state, "pending"), lte(inbox.availableAt, sql`now()`)),
        and(eq(inbox.state, "processing"), lte(inbox.leaseUntil, sql`now()`)),
      ),
    )
    .orderBy(asc(inbox.availableAt), asc(inbox.id))
    .limit(1)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)
  const candidate = candidates[0]
  if (candidate === undefined) return Option.none()
  const rows = yield* db
    .update(inbox)
    .set({
      state: "processing",
      attempts: sql`${inbox.attempts} + 1`,
      leaseToken: sql`gen_random_uuid()`,
      leaseUntil: sql`now() + ${leaseSeconds} * interval '1 second'`,
    })
    .where(eq(inbox.id, candidate.id))
    .returning()
    .pipe(atDatabase)
  const claimed = rows[0]
  if (claimed === undefined) return yield* new UnavailableError({ reason: "领取没有返回租约" })
  const decoded = yield* Schema.decodeUnknownEffect(inboxColumns)(claimed).pipe(Effect.option)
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
  return Option.some({
    id: row.id,
    token,
    attempts: row.attempts,
    payload: row.payload,
  })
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
        return yield* database.transaction(
          Effect.gen(function* () {
            const db = yield* Db
            return yield* claimNext(db, leaseSeconds)
          }),
        )
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (delivery) {
        const db = yield* Db
        const rows = yield* db
          .update(inbox)
          .set({ state: "completed", leaseToken: null, leaseUntil: null, lastError: null })
          .where(and(ownership(delivery), sql`${inbox.leaseUntil} > now()`))
          .returning({ id: inbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
      fail: Effect.fn("IngestQueue.fail")(function* (delivery, options) {
        const lastError = yield* encodeFailure(options.failure).pipe(atDatabase)
        const rows = yield* connection
          .update(inbox)
          .set({
            ...Option.match(options.retryAfter, {
              onNone: () => ({ state: "failed" as const, availableAt: sql`now()` }),
              onSome: (seconds) => ({
                state: "pending" as const,
                availableAt: sql`now() + ${seconds} * interval '1 second'`,
              }),
            }),
            leaseToken: null,
            leaseUntil: null,
            lastError,
          })
          .where(ownership(delivery))
          .returning({ id: inbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
      exhaust: Effect.fn("IngestQueue.exhaust")(function* (delivery) {
        const rows = yield* connection
          .update(inbox)
          .set({ state: "failed", leaseToken: null, leaseUntil: null })
          .where(ownership(delivery))
          .returning({ id: inbox.id })
          .pipe(atDatabase)
        return rows.length > 0
      }),
      prune: Effect.fn("IngestQueue.prune")(function* (before) {
        const db = yield* Db
        const result = yield* db
          .delete(inbox)
          .where(and(inArray(inbox.state, ["completed", "failed"]), lt(inbox.availableAt, before)))
          .pipe(atDatabase)
        return result.rowCount ?? 0
      }),
    })
  }),
)
